import * as THREE from 'three';
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js';
import { isFuzzyMatch, saveMemoryPalace, loadMemoryPalaceData } from './utils.js';
import { playModeTransitionSound } from './audio.js';
import { createScreenGlowMaterial, createSilhouetteMaterial } from './shaders.js';
import { 
    create3DIntroPanel, 
    createTextLabel, 
    updateTextLabel, 
    createHUD, 
    updateHUDCanvas, 
    createDeleteUI, 
    updateDeleteUICanvas 
} from './ui.js';

// ==========================================
// 1. Initialize scene and renderer
// ==========================================
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20);
scene.add(camera); 

const light = new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1);
light.position.set(0.5, 1, 0.25);
scene.add(light);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
document.body.appendChild(ARButton.createButton(renderer, { requiredFeatures: ['hit-test', 'anchors'] }));

// ==========================================
// 2. Global state and tracking
// ==========================================
const planeGeometry = new THREE.PlaneGeometry(0.5, 0.5); 
let memoryAnchors = []; 
let isRecallMode = false;
let aButtonPressedLastFrame = false;
let recallingTarget = null; 
let isIntroVisible = false; 
let needsIntroPositioning = false; 

let pendingAnchor = null;
let requestAnchorCreation = false;
const trackedAnchors = new Map(); 

const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.075, 0.1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x00ff00 })
);
reticle.matrixAutoUpdate = false;
reticle.visible = false;
scene.add(reticle);

// ==========================================
// 3. UI Setup
// ==========================================
const hudGroup = new THREE.Group();
scene.add(hudGroup);

const introPanelMesh = create3DIntroPanel();
scene.add(introPanelMesh);

renderer.xr.addEventListener('sessionstart', () => {
    isIntroVisible = true;
    introPanelMesh.visible = true;
    needsIntroPositioning = true; 
});

const statusLabel = createTextLabel("Ready");
statusLabel.visible = false;
scene.add(statusLabel);

let hudFadeTimer = 0;
const HUD_FADE_DURATION = 2.0;

const hudIndicator = createHUD();
hudIndicator.position.set(0, -0.2, -0.5);
hudGroup.add(hudIndicator); 

const screenGlowMaterial = createScreenGlowMaterial();
const screenGlowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), screenGlowMaterial);
screenGlowMesh.position.set(0, 0, -0.5);
screenGlowMesh.renderOrder = 9999;
hudGroup.add(screenGlowMesh); 

let glowTimer = 0;
const GLOW_DURATION = 1.5; 

const deleteUIMesh = createDeleteUI();
scene.add(deleteUIMesh);

// ==========================================
// 4. Memory Anchor Management
// ==========================================
function createMemoryAnchor(text, imageBase64, webxrAnchorOrMatrix) {
    const memoryNode = new THREE.Group(); 
    const visualGroup = new THREE.Group(); 
    visualGroup.position.y += 0.3; 
    memoryNode.add(visualGroup);
    
    memoryNode.userData.originalText = text.toLowerCase().trim();
    memoryNode.userData.imageBase64 = imageBase64; 
    memoryNode.userData.isRevealed = true; 
    
    const textureLoader = new THREE.TextureLoader();
    const texture = textureLoader.load("data:image/png;base64," + imageBase64);
    
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide });
    const imageMesh = new THREE.Mesh(planeGeometry, material);
    imageMesh.userData.parentAnchor = memoryNode; 
    visualGroup.add(imageMesh);
    
    const labelMesh = createTextLabel(text); 
    labelMesh.position.y = -0.35; 
    labelMesh.userData.parentAnchor = memoryNode; 
    visualGroup.add(labelMesh);

    const silhouetteMaterial = createSilhouetteMaterial(texture);
    const glowMesh = new THREE.Mesh(planeGeometry, silhouetteMaterial);
    glowMesh.visible = false;
    glowMesh.userData.isGlow = true;
    glowMesh.userData.material = silhouetteMaterial; 
    glowMesh.userData.parentAnchor = memoryNode; 
    visualGroup.add(glowMesh);
    
    if (typeof XRAnchor !== 'undefined' && webxrAnchorOrMatrix instanceof XRAnchor) {
        trackedAnchors.set(webxrAnchorOrMatrix, memoryNode);
        memoryNode.matrixAutoUpdate = false; 
    } else if (webxrAnchorOrMatrix && webxrAnchorOrMatrix.isMatrix4) {
        webxrAnchorOrMatrix.decompose(memoryNode.position, memoryNode.quaternion, memoryNode.scale);
        memoryNode.matrixAutoUpdate = true; 
    }

    scene.add(memoryNode);
    memoryAnchors.push(memoryNode);
    saveMemoryPalace(memoryAnchors);
}

// Load previously saved data
const savedData = loadMemoryPalaceData();
savedData.forEach(item => {
    const mat = new THREE.Matrix4().fromArray(item.matrix);
    createMemoryAnchor(item.text, item.image, mat);
});

// ==========================================
// 5. API & Recording Logic
// ==========================================
let mediaRecorder;
let audioChunks = [];
let isRecording = false;
let savedReticleMatrix = new THREE.Matrix4();

navigator.mediaDevices.getUserMedia({ audio: true })
    .then(stream => {
        mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
        
        mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) audioChunks.push(event.data);
        };

        mediaRecorder.onstop = async () => {
            if (isRecallMode && recallingTarget) {
                updateTextLabel(statusLabel, "⏳ Checking...");
                statusLabel.position.setFromMatrixPosition(recallingTarget.matrix);
                statusLabel.position.y += 0.7; 
                statusLabel.lookAt(camera.position);
                statusLabel.visible = true;
            } else {
                updateTextLabel(statusLabel, "⏳ Processing...");
            }
            
            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            audioChunks = []; 

            const formData = new FormData();
            formData.append('audio', audioBlob, 'recording.webm');
            formData.append('mode', isRecallMode ? 'recall' : 'create');

            try {
                const response = await fetch('/api/transcribe', { method: 'POST', body: formData });
                const data = await response.json();
                
                if (isRecallMode) {
                    if (data.text && recallingTarget) {
                        const spokenText = data.text.toLowerCase().replace(/[.,!?。，！？]/g, '').trim();
                        const targetText = recallingTarget.userData.originalText.replace(/[.,!?。，！？]/g, '').trim();

                        statusLabel.position.setFromMatrixPosition(recallingTarget.matrix);
                        statusLabel.position.y += 0.7;
                        statusLabel.lookAt(camera.position);

                        if (isFuzzyMatch(spokenText, targetText)) {
                            updateTextLabel(statusLabel, "✅ " + data.text);
                            recallingTarget.userData.isRevealed = true;
                            recallingTarget.children[0].children.forEach(child => {
                                if (child.userData.isGlow) child.visible = false;
                                else child.visible = true;
                            });
                        } else {
                            updateTextLabel(statusLabel, `❌ heard: ${data.text}`);
                            const glowMesh = recallingTarget.children[0].children.find(c => c.userData.isGlow);
                            if (glowMesh) {
                                glowMesh.userData.material.uniforms.isWrong.value = 1.0; 
                                setTimeout(() => {
                                    if(glowMesh.userData.material) {
                                        glowMesh.userData.material.uniforms.isWrong.value = 0.0; 
                                    }
                                }, 1000);
                            }
                        }
                    }
                    recallingTarget = null;
                    setTimeout(() => { statusLabel.visible = false; }, 2500);

                } else {
                    if (data.text && data.image) {
                        if (pendingAnchor) {
                            createMemoryAnchor(data.text, data.image, pendingAnchor);
                            pendingAnchor = null;
                        } else {
                            createMemoryAnchor(data.text, data.image, savedReticleMatrix);
                        }
                        statusLabel.visible = false; 
                    } else {
                        updateTextLabel(statusLabel, "❌ Cannot hear");
                    }
                }
            } catch (error) {
                console.error(error);
                updateTextLabel(statusLabel, "❌ Server Error");
            }
        };
    })
    .catch(err => console.error("Microphone access denied", err));

// ==========================================
// 6. Controller events
// ==========================================
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock(); 
const DELETE_TIME = 1.5; 
let isSqueezing = false;
let activeController = null;
let deletingTarget = null; 
let deleteProgress = 0;  

const rightController = renderer.xr.getController(0);

const laserGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -5)
]);
const laserMaterial = new THREE.LineBasicMaterial({ color: 0xff0000 });
const laserLine = new THREE.Line(laserGeometry, laserMaterial);
laserLine.visible = false;            
rightController.add(laserLine);       

rightController.addEventListener('selectstart', onSelectStart);
rightController.addEventListener('selectend', onSelectEnd);
rightController.addEventListener('squeezestart', onSqueezeStart);
rightController.addEventListener('squeezeend', onSqueezeEnd);
scene.add(rightController);

function toggleRecallMode() {
    isRecallMode = !isRecallMode;
    
    playModeTransitionSound(isRecallMode);
    screenGlowMaterial.uniforms.isRecallModeGlow.value = isRecallMode ? 1.0 : 0.0;
    
    glowTimer = GLOW_DURATION;
    statusLabel.visible = false;

    if (isRecallMode) {
        updateHUDCanvas(hudIndicator, '🔮 RECALL MODE', '#00ffff');
        hudIndicator.material.opacity = 1.0;
        hudIndicator.visible = true;
        hudFadeTimer = HUD_FADE_DURATION; 

        laserMaterial.color.setHex(0x00ff00); 
        laserLine.visible = true;             
        
        memoryAnchors.forEach(anchor => {
            anchor.userData.isRevealed = false;
            anchor.children[0].children.forEach(child => {
                if (child.userData.isGlow) {
                    child.visible = true;
                    child.userData.material.uniforms.isWrong.value = 0.0;
                } else {
                    child.visible = false;
                }
            });
        });
    } else {
        updateHUDCanvas(hudIndicator, '✨ CREATE MODE', '#ffb000');
        hudIndicator.material.opacity = 1.0;
        hudIndicator.visible = true;
        hudFadeTimer = HUD_FADE_DURATION; 

        laserMaterial.color.setHex(0xff0000); 
        laserLine.visible = false;            
        
        memoryAnchors.forEach(anchor => {
            anchor.userData.isRevealed = true;
            anchor.children[0].children.forEach(child => {
                if (child.userData.isGlow) child.visible = false;
                else child.visible = true;
            });
        });
    }
}

function onSelectStart(event) {
    if (isIntroVisible) {
        isIntroVisible = false;
        introPanelMesh.visible = false;
        playModeTransitionSound(false);
        return; 
    }

    if (isRecallMode) {
        const controller = event.target;
        const tempMatrix = new THREE.Matrix4();
        tempMatrix.identity().extractRotation(controller.matrixWorld);
        raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
        raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);

        const intersects = raycaster.intersectObjects(memoryAnchors, true);
        if (intersects.length > 0) {
            let object = intersects[0].object;
            if (object.userData && object.userData.parentAnchor) {
                const anchor = object.userData.parentAnchor;
                if (!anchor.userData.isRevealed) {
                    recallingTarget = anchor;
                    
                    if (mediaRecorder && mediaRecorder.state === 'inactive') {
                        isRecording = true;
                        updateTextLabel(statusLabel, "🎙️ Recalling...");
                        statusLabel.position.setFromMatrixPosition(recallingTarget.matrix);
                        statusLabel.position.y += 0.7;
                        statusLabel.lookAt(camera.position);
                        statusLabel.visible = true;
                        mediaRecorder.start();
                    }
                }
            }
        }
    } else {
        if (reticle.visible && mediaRecorder && mediaRecorder.state === 'inactive') {
            isRecording = true;
            savedReticleMatrix.copy(reticle.matrix);
            
            updateTextLabel(statusLabel, "🎙️ Listening...");
            statusLabel.position.setFromMatrixPosition(savedReticleMatrix);
            statusLabel.position.y += 0.3;
            statusLabel.lookAt(camera.position);
            statusLabel.visible = true;
            
            requestAnchorCreation = true;
            mediaRecorder.start();
        }
    }
}

function onSelectEnd() {
    if (isRecording && mediaRecorder && mediaRecorder.state === 'recording') {
        isRecording = false;
        mediaRecorder.stop(); 
    }
}

function onSqueezeStart(event) {
    if (!isRecallMode && !isIntroVisible) {
        isSqueezing = true;
        activeController = event.target;
        laserLine.visible = true; 
    }
}

function onSqueezeEnd() {
    if (!isRecallMode) {
        isSqueezing = false;
        activeController = null;
        deletingTarget = null;
        deleteProgress = 0;
        deleteUIMesh.visible = false;
        laserLine.visible = false; 
    }
}

// ==========================================
// 7. Animation loop
// ==========================================
let hitTestSource = null;
let hitTestSourceRequested = false;

renderer.setAnimationLoop((time, frame) => {
    const delta = clock.getDelta(); 
    const elapsedTime = clock.getElapsedTime(); 

    hudGroup.position.copy(camera.position);
    hudGroup.quaternion.copy(camera.quaternion);

    if (needsIntroPositioning && frame) {
        const direction = new THREE.Vector3(0, 0, -1.2);
        direction.applyQuaternion(camera.quaternion);
        introPanelMesh.position.copy(camera.position).add(direction);
        
        introPanelMesh.lookAt(camera.position);
        introPanelMesh.rotation.x = 0;
        introPanelMesh.rotation.z = 0;

        needsIntroPositioning = false;
    }

    if (hudFadeTimer > 0) {
        hudFadeTimer -= delta;
        if (hudFadeTimer < HUD_FADE_DURATION / 2) {
            hudIndicator.material.opacity = Math.max(0, (hudFadeTimer / (HUD_FADE_DURATION / 2)));
        }
        if (hudFadeTimer <= 0) {
            hudIndicator.visible = false;
        }
    }

    if (glowTimer > 0) {
        glowTimer -= delta;
        const progress = Math.max(0, glowTimer / GLOW_DURATION);
        const curve = Math.sin(progress * Math.PI); 
        screenGlowMaterial.uniforms.intensity.value = curve;
    } else {
        screenGlowMaterial.uniforms.intensity.value = 0;
    }
    screenGlowMaterial.uniforms.time.value = elapsedTime;

    if (frame) {
        const referenceSpace = renderer.xr.getReferenceSpace();
        const session = renderer.xr.getSession();

        if (session && session.inputSources) {
            for (const source of session.inputSources) {
                if (source.handedness === 'right' && source.gamepad) {
                    const aButton = source.gamepad.buttons[4];
                    if (aButton && aButton.pressed && !isIntroVisible) {
                        if (!aButtonPressedLastFrame) {
                            toggleRecallMode();
                            aButtonPressedLastFrame = true;
                        }
                    } else {
                        aButtonPressedLastFrame = false;
                    }
                }
            }
        }

        trackedAnchors.forEach((memoryNode, xrAnchor) => {
            const anchorPose = frame.getPose(xrAnchor.anchorSpace, referenceSpace);
            if (anchorPose) {
                memoryNode.matrix.fromArray(anchorPose.transform.matrix);
                memoryNode.visible = true;
            } else {
                memoryNode.visible = false; 
            }
        });

        if (hitTestSourceRequested === false) {
            session.requestReferenceSpace('viewer').then((refSpace) => {
                session.requestHitTestSource({ space: refSpace }).then((source) => {
                    hitTestSource = source;
                });
            });
            session.addEventListener('end', () => {
                hitTestSourceRequested = false;
                hitTestSource = null;
            });
            hitTestSourceRequested = true;
        }

        if (hitTestSource && !isRecallMode && !isIntroVisible) {
            const hitTestResults = frame.getHitTestResults(hitTestSource);
            if (hitTestResults.length > 0) {
                const hit = hitTestResults[0];
                const pose = hit.getPose(referenceSpace);
                reticle.visible = true;
                reticle.matrix.fromArray(pose.transform.matrix);

                if (requestAnchorCreation) {
                    hit.createAnchor().then(anchor => {
                        pendingAnchor = anchor;
                    }).catch(err => console.error("Error creating anchor:", err));
                    requestAnchorCreation = false;
                }
            } else {
                reticle.visible = false;
            }
        } else {
            reticle.visible = false;
        }
    }

    if (isSqueezing && !deletingTarget && activeController && !isRecallMode && !isIntroVisible) {
        activeController.updateMatrixWorld(true);
        const tempMatrix = new THREE.Matrix4();
        tempMatrix.identity().extractRotation(activeController.matrixWorld);
        raycaster.ray.origin.setFromMatrixPosition(activeController.matrixWorld);
        raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);

        const intersects = raycaster.intersectObjects(memoryAnchors, true);

        if (intersects.length > 0) {
            const hitMesh = intersects[0].object;
            if (hitMesh.userData && hitMesh.userData.parentAnchor) {
                deletingTarget = hitMesh.userData.parentAnchor;
                deleteProgress = 0;
                deleteUIMesh.visible = true;
                updateDeleteUICanvas(deleteUIMesh, 0);
            }
        }
    }

    if (deletingTarget && !isRecallMode) {
        deleteProgress += delta / DELETE_TIME; 

        deleteUIMesh.position.setFromMatrixPosition(deletingTarget.matrix);
        deleteUIMesh.position.y += 0.3; 

        const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        
        deleteUIMesh.position.addScaledVector(rightVec, 0.15);
        deleteUIMesh.position.addScaledVector(upVec, 0.05);
        deleteUIMesh.lookAt(camera.position);

        updateDeleteUICanvas(deleteUIMesh, deleteProgress);

        if (deleteProgress >= 1.0) {
            scene.remove(deletingTarget);
            memoryAnchors = memoryAnchors.filter(obj => obj !== deletingTarget);

            for (let [xrAnchor, node] of trackedAnchors.entries()) {
                if (node === deletingTarget) {
                    xrAnchor.delete();
                    trackedAnchors.delete(xrAnchor);
                    break;
                }
            }

            deletingTarget.traverse((child) => {
                if (child.isMesh) {
                    if (child.geometry !== planeGeometry) child.geometry.dispose(); 
                    if (child.material && child.material.map && child.geometry !== planeGeometry) {
                        child.material.map.dispose(); 
                        child.material.dispose();
                    }
                }
            });

            deletingTarget = null;
            deleteProgress = 0;
            deleteUIMesh.visible = false;
            isSqueezing = false; 
            laserLine.visible = false;
            
            saveMemoryPalace(memoryAnchors);
        }
    }

    memoryAnchors.forEach(anchorGroup => {
        const visualGroup = anchorGroup.children[0];
        visualGroup.lookAt(camera.position);
        
        if (!anchorGroup.userData.isRevealed) {
            visualGroup.children.forEach(child => {
                if (child.userData.isGlow && child.visible) {
                    child.userData.material.uniforms.time.value = elapsedTime;
                }
            });
        }
    });

    renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});