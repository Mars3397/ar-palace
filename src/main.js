import * as THREE from 'three';
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js';

// ==========================================
// 1. Initialize scene and renderer
// ==========================================
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20);
const light = new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1);
light.position.set(0.5, 1, 0.25);
scene.add(light);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
document.body.appendChild(ARButton.createButton(renderer, { requiredFeatures: ['hit-test'] }));

// ==========================================
// 2. Create reticle
// ==========================================
const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.075, 0.1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x00ff00 })
);
reticle.matrixAutoUpdate = false;
reticle.visible = false;
scene.add(reticle);

// ==========================================
// 3. Global variables and geometry
// ==========================================
// Shared 0.5x0.5 plane for dynamically generated images
const planeGeometry = new THREE.PlaneGeometry(0.5, 0.5); 
let memoryAnchors = []; // All spawned anchor groups

// ==========================================
// 4. UI: dynamic text labels and status
// ==========================================
function createTextLabel(text) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    const fontSize = 60;
    ctx.font = `bold ${fontSize}px Arial`;
    
    const textMetrics = ctx.measureText(text);
    const textWidth = textMetrics.width;
    const padding = 80; 
    
    const minWidth = 512;       
    const canvasHeight = 128;    
    const canvasWidth = Math.max(minWidth, textWidth + padding); 
    
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    ctx.font = `bold ${fontSize}px Arial`; 
    
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.roundRect(0, 0, canvas.width, canvas.height, 20); 
    ctx.fill();
    
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    
    const baseHeight = 0.1; 
    const aspectRatio = canvasWidth / canvasHeight; 
    const dynamicWidth = baseHeight * aspectRatio; 
    
    const geometry = new THREE.PlaneGeometry(dynamicWidth, baseHeight); 
    return new THREE.Mesh(geometry, material);
}

const statusLabel = createTextLabel("Ready");
statusLabel.visible = false;
scene.add(statusLabel);

// ==========================================
// 5. Delete system: UI and laser ray
// ==========================================
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock(); 
const DELETE_TIME = 1.5; // Seconds required to trigger delete
let isSqueezing = false;
let activeController = null;
let deletingTarget = null; 
let deleteProgress = 0;    

function createDeleteUI() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), material);
    mesh.visible = false;
    mesh.renderOrder = 999; 
    return mesh;
}

const deleteUIMesh = createDeleteUI();
scene.add(deleteUIMesh);

function updateDeleteUICanvas(progress) {
    const canvas = deleteUIMesh.material.map.image;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const center = size / 2;
    
    ctx.clearRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.beginPath();
    ctx.arc(center, center, center - 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ff4444';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    const offset = 40;
    ctx.beginPath();
    ctx.moveTo(center - offset, center - offset);
    ctx.lineTo(center + offset, center + offset);
    ctx.moveTo(center + offset, center - offset);
    ctx.lineTo(center - offset, center + offset);
    ctx.stroke();

    if (progress > 0) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 15;
        ctx.beginPath();
        const startAngle = -Math.PI / 2; 
        const endAngle = startAngle + (progress * Math.PI * 2);
        ctx.arc(center, center, center - 20, startAngle, endAngle);
        ctx.stroke();
    }

    deleteUIMesh.material.map.needsUpdate = true;
}

// ==========================================
// 6. Create memory anchors with dynamic images
// ==========================================
function createMemoryAnchor(text, imageBase64, targetMatrix) {
    const memoryNode = new THREE.Group();
    memoryNode.position.setFromMatrixPosition(targetMatrix);
    memoryNode.position.y += 0.3; 
    
    // Load texture from Base64 string
    const textureLoader = new THREE.TextureLoader();
    // data: URL prefix so the browser treats it as an image
    const texture = textureLoader.load("data:image/png;base64," + imageBase64);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide });
    
    const imageMesh = new THREE.Mesh(planeGeometry, material);
    imageMesh.userData.parentAnchor = memoryNode; 
    memoryNode.add(imageMesh);
    
    const labelMesh = createTextLabel(text); 
    labelMesh.position.y = -0.35; 
    labelMesh.userData.parentAnchor = memoryNode; 
    memoryNode.add(labelMesh);
    
    scene.add(memoryNode);
    memoryAnchors.push(memoryNode);
}

// ==========================================
// 7. Recording, API requests, and microphone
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
            // UI: processing audio and image
            statusLabel.material = createTextLabel("⏳ Processing ...").material;
            
            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            audioChunks = []; 

            const formData = new FormData();
            formData.append('audio', audioBlob, 'recording.webm');

            try {
                const response = await fetch('/api/transcribe', {
                    method: 'POST',
                    body: formData
                });
                
                const data = await response.json();
                
                // Expect both text and image from API
                if (data.text && data.image) {
                    createMemoryAnchor(data.text, data.image, savedReticleMatrix);
                    statusLabel.visible = false; 
                } else if (data.error) {
                    statusLabel.material = createTextLabel("❌ " + data.error).material;
                } else {
                    statusLabel.material = createTextLabel("❌ Cannot hear").material;
                }
            } catch (error) {
                console.error(error);
                statusLabel.material = createTextLabel("❌ Server Error").material;
            }
        };
    })
    .catch(err => console.error("Microphone access denied", err));

// ==========================================
// 8. Controller events (voice record and hold-to-delete)
// ==========================================
const rightController = renderer.xr.getController(0);

// Red laser helper line
const laserGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),       // Origin: controller center
    new THREE.Vector3(0, 0, -5)       // End: 5 m forward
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

// Voice recording (index trigger)
function onSelectStart() {
    if (reticle.visible && mediaRecorder && mediaRecorder.state === 'inactive') {
        isRecording = true;
        savedReticleMatrix.copy(reticle.matrix);
        
        statusLabel.position.setFromMatrixPosition(savedReticleMatrix);
        statusLabel.position.y += 0.3;
        statusLabel.material = createTextLabel("🎙️ Listening...").material;
        statusLabel.lookAt(camera.position);
        statusLabel.visible = true;
        
        mediaRecorder.start();
    }
}

function onSelectEnd() {
    if (isRecording && mediaRecorder && mediaRecorder.state === 'recording') {
        isRecording = false;
        mediaRecorder.stop(); 
    }
}

// Hold to delete (grip) — laser ray selection
function onSqueezeStart(event) {
    isSqueezing = true;
    activeController = event.target;
    laserLine.visible = true; 
}

function onSqueezeEnd() {
    isSqueezing = false;
    activeController = null;
    deletingTarget = null;
    deleteProgress = 0;
    deleteUIMesh.visible = false;
    laserLine.visible = false; 
}

// ==========================================
// 9. Animation loop (hit-test, billboarding, delete ray)
// ==========================================
let hitTestSource = null;
let hitTestSourceRequested = false;

renderer.setAnimationLoop((time, frame) => {
    const delta = clock.getDelta(); 

    if (frame) {
        const referenceSpace = renderer.xr.getReferenceSpace();
        const session = renderer.xr.getSession();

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

        if (hitTestSource) {
            const hitTestResults = frame.getHitTestResults(hitTestSource);
            if (hitTestResults.length > 0) {
                const hit = hitTestResults[0];
                const pose = hit.getPose(referenceSpace);
                reticle.visible = true;
                reticle.matrix.fromArray(pose.transform.matrix);
            } else {
                reticle.visible = false;
            }
        }
    }

    // Continuous laser raycast while squeezing
    if (isSqueezing && !deletingTarget && activeController) {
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
                updateDeleteUICanvas(0);
            }
        }
    }

    // Delete progress animation
    if (deletingTarget) {
        deleteProgress += delta / DELETE_TIME; 

        deleteUIMesh.position.copy(deletingTarget.position);
        deleteUIMesh.position.x += 0.25; 
        deleteUIMesh.position.y += 0.25;
        deleteUIMesh.lookAt(camera.position);

        updateDeleteUICanvas(deleteProgress);

        if (deleteProgress >= 1.0) {
            scene.remove(deletingTarget);
            
            memoryAnchors = memoryAnchors.filter(obj => obj !== deletingTarget);

            deletingTarget.traverse((child) => {
                if (child.isMesh) {
                    if (child.geometry !== planeGeometry) {
                        child.geometry.dispose(); 
                    }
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
        }
    }

    // Face camera (billboarding)
    memoryAnchors.forEach(anchorGroup => {
        anchorGroup.lookAt(camera.position);
    });

    renderer.render(scene, camera);
});

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});
