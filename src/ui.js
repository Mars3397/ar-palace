import * as THREE from 'three';

export function create3DIntroPanel() {
    const canvas = document.createElement('canvas');
    canvas.width = 1400;
    canvas.height = 1100;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(20, 20, 20, 0.85)';
    ctx.beginPath();
    ctx.roundRect(0, 0, 1400, 1100, 40);
    ctx.fill();
    ctx.strokeStyle = '#00ffff';
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = '#00ffff';
    ctx.font = 'bold 70px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('🔮 AR Memory Palace', 700, 110);

    ctx.fillStyle = '#ffb000';
    ctx.textAlign = 'left';
    ctx.font = 'bold 45px Arial';
    ctx.fillText('✨ Create Mode (Building your palace)', 60, 230);

    ctx.fillStyle = '#ffffff';
    ctx.font = '36px Arial';
    ctx.fillText('• Add Objects: Aim at a surface, hold Right Trigger, and speak the item name.', 60, 300);
    ctx.fillText('• Delete Objects: Hold Right Grip and aim the red laser at an object.', 60, 370);

    ctx.fillStyle = '#00ffff';
    ctx.font = 'bold 45px Arial';
    ctx.fillText('🔮 Recall Mode (Testing your memory)', 60, 490);

    ctx.fillStyle = '#ffffff';
    ctx.font = '36px Arial';
    ctx.fillText('• Toggle Mode: Press the A Button on your right controller.', 60, 560);
    ctx.fillText('• Recall: Aim the green laser at a glowing shape, hold Right Trigger, and speak.', 60, 630);
    ctx.fillText('• Forgiveness: Pronunciation doesn\'t have to be 100% perfect. Just try your best!', 60, 700);

    ctx.fillStyle = '#00ff00';
    ctx.font = 'bold 45px Arial';
    ctx.fillText('🧠 Pro Tip: Spatial Linking', 60, 830);

    ctx.fillStyle = '#dddddd';
    ctx.font = '36px Arial';
    ctx.fillText('Place objects in logical physical locations (e.g., place "Network" near your router).', 60, 900);
    ctx.fillText('Your brain\'s spatial memory will naturally do the heavy lifting for you!', 60, 970);

    ctx.fillStyle = '#ffff00';
    ctx.font = 'bold 42px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('👉 Pull Right Trigger to close this window and begin 👈', 700, 1060);

    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.1), material);
    
    mesh.visible = false;
    return mesh;
}

export function createTextLabel(text) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    const fontSize = 60;
    ctx.font = `bold ${fontSize}px Arial`;
    const textWidth = ctx.measureText(text).width;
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
    
    return new THREE.Mesh(new THREE.PlaneGeometry(dynamicWidth, baseHeight), material);
}

export function updateTextLabel(mesh, text) {
    const tempMesh = createTextLabel(text);
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
        if (mesh.material.map) mesh.material.map.dispose();
        mesh.material.dispose();
    }
    mesh.geometry = tempMesh.geometry;
    mesh.material = tempMesh.material;
}

export function createHUD() {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 128;
    
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, opacity: 1.0 });
    return new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.075), material);
}

export function updateHUDCanvas(hudIndicator, text, colorHex) {
    const canvas = hudIndicator.material.map.image;
    const ctx = canvas.getContext('2d');
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = colorHex;
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 10;
    ctx.font = 'bold 45px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    
    hudIndicator.material.map.needsUpdate = true;
}

export function createDeleteUI() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15), material);
    mesh.visible = false;
    mesh.renderOrder = 999; 
    return mesh;
}

export function updateDeleteUICanvas(deleteUIMesh, progress) {
    const canvas = deleteUIMesh.material.map.image;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const center = size / 2;
    
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.beginPath(); ctx.arc(center, center, center - 10, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = '#ff4444'; ctx.lineWidth = 15; ctx.lineCap = 'round';
    const offset = 40;
    ctx.beginPath(); ctx.moveTo(center - offset, center - offset); ctx.lineTo(center + offset, center + offset);
    ctx.moveTo(center + offset, center - offset); ctx.lineTo(center - offset, center + offset); ctx.stroke();

    if (progress > 0) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 15; ctx.beginPath();
        const startAngle = -Math.PI / 2; 
        const endAngle = startAngle + (progress * Math.PI * 2);
        ctx.arc(center, center, center - 20, startAngle, endAngle); ctx.stroke();
    }
    deleteUIMesh.material.map.needsUpdate = true;
}