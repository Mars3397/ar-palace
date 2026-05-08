import * as THREE from 'three';
import { ARButton } from 'three/examples/jsm/webxr/ARButton.js';

// 模擬的記憶字卡庫
const conceptList = ["Cute Tiger", "Mitochondria", "Quantum Physics", "React.js"];
let currentConceptIndex = 0;

// 1. 初始化基礎場景
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 20);
const light = new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1);
light.position.set(0.5, 1, 0.25);
scene.add(light);

// 2. 初始化渲染器
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);
document.body.appendChild(ARButton.createButton(renderer, { requiredFeatures: ['hit-test'] }));

// 3. 建立準星 (尺寸縮小一半：0.15->0.075, 0.2->0.1)
const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.075, 0.1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x00ff00 })
);
reticle.matrixAutoUpdate = false;
reticle.visible = false;
scene.add(reticle);

// 4. 準備 2.5D 材質 (改用 PlaneGeometry 解決歪頭旋轉問題，尺寸直接在 Geometry 設定 0.5)
const textureLoader = new THREE.TextureLoader();
const spriteTexture = textureLoader.load('test.png');
// 使用 DoubleSide 確保走到背後也看得到
const planeMaterial = new THREE.MeshBasicMaterial({ map: spriteTexture, transparent: true, side: THREE.DoubleSide });
const planeGeometry = new THREE.PlaneGeometry(0.5, 0.5);

// 儲存所有生成的物件，以便在動畫迴圈中更新它們的面對方向
const memoryAnchors = [];

// 5. 設定手把控制器 (同時綁定左手 0 與右手 1)
const controller0 = renderer.xr.getController(0);
controller0.addEventListener('select', onSelect);
scene.add(controller0);

const controller1 = renderer.xr.getController(1);
controller1.addEventListener('select', onSelect);
scene.add(controller1);

// --- 新增：動態文字標籤生成器 ---
function createTextLabel(text) {
    // 建立一塊隱形的畫布 (解析度設高一點文字才不會糊)
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    
    // 畫一個半透明的黑色背景 (確保在明亮的客廳也能看清白字)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    ctx.roundRect(0, 0, canvas.width, canvas.height, 20); // 圓角矩形
    ctx.fill();
    
    // 設定文字樣式並畫在正中央
    ctx.fillStyle = 'white';
    ctx.font = 'bold 60px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    
    // 將 Canvas 轉換為 Three.js 的材質
    const texture = new THREE.CanvasTexture(canvas);
    // 關閉 depthWrite 避免半透明材質互相遮擋的破圖問題
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    
    // 依照 Canvas 比例 (4:1) 建立平面
    const geometry = new THREE.PlaneGeometry(0.4, 0.1); 
    const labelMesh = new THREE.Mesh(geometry, material);
    
    return labelMesh;
}

function onSelect() {
    if (reticle.visible) {
        // 1. 建立一個群組 (Group) 來容納圖片與標籤
        const memoryNode = new THREE.Group();
        memoryNode.position.setFromMatrixPosition(reticle.matrix);
        memoryNode.position.y += 0.3; // 稍微抬高，給標籤留空間
        
        // 2. 加入 2.5D 圖片
        const imageMesh = new THREE.Mesh(planeGeometry, planeMaterial);
        memoryNode.add(imageMesh);
        
        // 3. 取得當前的單字，並生成標籤
        const currentWord = conceptList[currentConceptIndex % conceptList.length];
        const labelMesh = createTextLabel(currentWord); 
        labelMesh.position.y = -0.35; // 將標籤放在圖片的正下方
        memoryNode.add(labelMesh);
        
        // 4. 將整個群組加入場景與追蹤陣列
        scene.add(memoryNode);
        memoryAnchors.push(memoryNode);
        
        // 切換到下一個單字
        currentConceptIndex = (currentConceptIndex + 1) % conceptList.length;
    }
}

// 6. Hit-Test 變數與動畫迴圈設定
let hitTestSource = null;
let hitTestSourceRequested = false;

renderer.setAnimationLoop((time, frame) => {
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

    // 確保所有物件都面向相機 (lookAt 預設鎖定 Y 軸向上，因此不會隨頭部歪斜而產生不自然的旋轉)
    // 現在是讓整個「群組 (圖片+文字)」一起面向相機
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