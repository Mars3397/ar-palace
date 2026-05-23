import * as THREE from 'three';
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js';

// ==========================================
// 1. 初始化基礎場景與渲染器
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
// 2. 建立準星 (Reticle)
// ==========================================
const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.075, 0.1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x00ff00 })
);
reticle.matrixAutoUpdate = false;
reticle.visible = false;
scene.add(reticle);

// ==========================================
// 3. 準備 2.5D 材質 (預先載入圖片)
// ==========================================
const textureLoader = new THREE.TextureLoader();
const planeGeometry = new THREE.PlaneGeometry(0.5, 0.5);

const layerMaterials = {
    physical: new THREE.MeshBasicMaterial({ map: textureLoader.load('generated_images/physical.png'), transparent: true, side: THREE.DoubleSide }),
    dataLink: new THREE.MeshBasicMaterial({ map: textureLoader.load('generated_images/data_link.png'), transparent: true, side: THREE.DoubleSide }),
    network: new THREE.MeshBasicMaterial({ map: textureLoader.load('generated_images/network.png'), transparent: true, side: THREE.DoubleSide }),
    transport: new THREE.MeshBasicMaterial({ map: textureLoader.load('generated_images/transport.png'), transparent: true, side: THREE.DoubleSide }),
    session: new THREE.MeshBasicMaterial({ map: textureLoader.load('generated_images/session.png'), transparent: true, side: THREE.DoubleSide }),
    presentation: new THREE.MeshBasicMaterial({ map: textureLoader.load('generated_images/presentation.png'), transparent: true, side: THREE.DoubleSide }),
    application: new THREE.MeshBasicMaterial({ map: textureLoader.load('generated_images/application.png'), transparent: true, side: THREE.DoubleSide }),
    error: new THREE.MeshBasicMaterial({ map: textureLoader.load('generated_images/error.png'), transparent: true, side: THREE.DoubleSide })
};

const memoryAnchors = []; // 儲存所有生成的物件陣列

// ==========================================
// 4. UI 系統：動態文字標籤與狀態提示
// ==========================================
function createTextLabel(text) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    const fontSize = 60;
    ctx.font = `bold ${fontSize}px Arial`;
    
    // 動態計算寬度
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
    
    // 依據畫布比例動態計算 3D 空間中的寬度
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
// 5. 刪除系統：長按進度條 UI 與 Raycaster
// ==========================================
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock(); 
const DELETE_TIME = 2.0; 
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

    // 黑色底色
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.beginPath();
    ctx.arc(center, center, center - 10, 0, Math.PI * 2);
    ctx.fill();

    // 紅色叉叉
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

    // 白色進度條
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
// 6. 核心業務邏輯：語音辨識與物件生成
// ==========================================
function analyzeSpeech(text) {
    const lowerText = text.toLowerCase();
    
    if (lowerText.includes('physical')) return { material: layerMaterials.physical, label: 'Physical' };
    if (lowerText.includes('data') || lowerText.includes('link')) return { material: layerMaterials.dataLink, label: 'Data Link' };
    if (lowerText.includes('network')) return { material: layerMaterials.network, label: 'Network' };
    if (lowerText.includes('transport')) return { material: layerMaterials.transport, label: 'Transport' };
    if (lowerText.includes('session')) return { material: layerMaterials.session, label: 'Session' };
    if (lowerText.includes('presentation')) return { material: layerMaterials.presentation, label: 'Presentation' };
    if (lowerText.includes('application') || lowerText.includes('app')) return { material: layerMaterials.application, label: 'Application' };
    
    return { material: layerMaterials.error, label: text }; 
}

function createMemoryAnchor(rawText, targetMatrix) {
    const { material, label } = analyzeSpeech(rawText);

    const memoryNode = new THREE.Group();
    memoryNode.position.setFromMatrixPosition(targetMatrix);
    memoryNode.position.y += 0.3; 
    
    const imageMesh = new THREE.Mesh(planeGeometry, material);
    memoryNode.add(imageMesh);
    
    const labelMesh = createTextLabel(label); 
    labelMesh.position.y = -0.35; 
    memoryNode.add(labelMesh);
    
    scene.add(memoryNode);
    memoryAnchors.push(memoryNode);
}

// ==========================================
// 7. 錄音與麥克風設定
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
            statusLabel.material = createTextLabel("⏳ Processing AI...").material;
            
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
                
                if (data.text) {
                    createMemoryAnchor(data.text, savedReticleMatrix);
                    statusLabel.visible = false; 
                } else {
                    statusLabel.material = createTextLabel("❌ Cannot hear").material;
                }
            } catch (error) {
                console.error(error);
                statusLabel.material = createTextLabel("❌ Server Error").material;
            }
        };
    })
    .catch(err => console.error("無法存取麥克風", err));

// ==========================================
// 8. 控制器事件綁定 (語音錄製與長按刪除) - 僅保留單手
// ==========================================
const rightController = renderer.xr.getController(0);

// --- 新增：建立紅色的雷射輔助線 ---
const laserGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),       // 起點：手把中心
    new THREE.Vector3(0, 0, -5)       // 終點：往前射出 5 公尺
]);
const laserMaterial = new THREE.LineBasicMaterial({ color: 0xff0000 });
const laserLine = new THREE.Line(laserGeometry, laserMaterial);
laserLine.visible = false;            // 平常隱藏
rightController.add(laserLine);       // 把雷射綁定在右手上

rightController.addEventListener('selectstart', onSelectStart);
rightController.addEventListener('selectend', onSelectEnd);
rightController.addEventListener('squeezestart', onSqueezeStart);
rightController.addEventListener('squeezeend', onSqueezeEnd);
scene.add(rightController);

// -- 語音錄製 (食指) --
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

// -- 長按刪除 (中指) --
function onSqueezeStart(event) {
    laserLine.visible = true; // 顯示紅色雷射線

    const controller = event.target;
    
    const tempMatrix = new THREE.Matrix4();
    tempMatrix.identity().extractRotation(controller.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);

    const intersects = raycaster.intersectObjects(memoryAnchors, true);

    if (intersects.length > 0) {
        let object = intersects[0].object;
        while (object.parent && !memoryAnchors.includes(object)) {
            object = object.parent;
        }

        if (memoryAnchors.includes(object)) {
            deletingTarget = object;
            deleteProgress = 0;
            deleteUIMesh.visible = true;
            updateDeleteUICanvas(0);
        }
    }
}

function onSqueezeEnd() {
    laserLine.visible = false; // 隱藏紅色雷射線

    deletingTarget = null;
    deleteProgress = 0;
    deleteUIMesh.visible = false;
}

// ==========================================
// 9. 動畫迴圈與渲染 (Hit-Test & Billboarding & 刪除進度)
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

    // 處理刪除進度動畫
    if (deletingTarget) {
        deleteProgress += delta / DELETE_TIME; 

        deleteUIMesh.position.copy(deletingTarget.position);
        deleteUIMesh.position.x += 0.25; 
        deleteUIMesh.position.y += 0.25;
        deleteUIMesh.lookAt(camera.position);

        updateDeleteUICanvas(deleteProgress);

        if (deleteProgress >= 1.0) {
            scene.remove(deletingTarget);
            
            const index = memoryAnchors.indexOf(deletingTarget);
            if (index > -1) {
                memoryAnchors.splice(index, 1);
            }

            deletingTarget = null;
            deleteUIMesh.visible = false;
        }
    }

    // 面向相機 (Billboarding)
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