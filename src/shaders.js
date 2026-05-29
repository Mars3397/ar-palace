import * as THREE from 'three';

export function createScreenGlowMaterial() {
    return new THREE.ShaderMaterial({
        uniforms: {
            intensity: { value: 0.0 },
            time: { value: 0.0 },
            isRecallModeGlow: { value: 0.0 } 
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            varying vec2 vUv;
            uniform float intensity;
            uniform float time;
            uniform float isRecallModeGlow;
            void main() {
                float dist = distance(vUv, vec2(0.5));
                float alpha = smoothstep(0.1, 0.45, dist);
                
                vec3 recall1 = vec3(0.1, 0.4, 1.0); 
                vec3 recall2 = vec3(0.0, 1.0, 1.0); 
                vec3 recall3 = vec3(0.6, 0.2, 1.0); 
                
                vec3 create1 = vec3(1.0, 0.4, 0.0); 
                vec3 create2 = vec3(1.0, 0.8, 0.1); 
                vec3 create3 = vec3(1.0, 0.2, 0.4); 
                
                vec3 c1 = mix(create1, recall1, isRecallModeGlow);
                vec3 c2 = mix(create2, recall2, isRecallModeGlow);
                vec3 c3 = mix(create3, recall3, isRecallModeGlow);
                
                float mix1 = sin(vUv.x * 5.0 + time * 2.0) * 0.5 + 0.5;
                float mix2 = cos(vUv.y * 4.0 - time * 1.5) * 0.5 + 0.5;
                
                vec3 finalColor = mix(mix(c1, c2, mix1), c3, mix2);
                
                gl_FragColor = vec4(finalColor, alpha * intensity * 0.8);
            }
        `,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending 
    });
}

export function createSilhouetteMaterial(texture) {
    return new THREE.ShaderMaterial({
        uniforms: {
            tDiffuse: { value: texture },
            time: { value: 0.0 },
            isWrong: { value: 0.0 } 
        },
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform float time;
            uniform float isWrong;
            varying vec2 vUv;
            void main() {
                vec4 texColor = texture2D(tDiffuse, vUv);
                if(texColor.a < 0.1) discard;

                float wave = sin(vUv.y * 20.0 - time * 4.0) * 0.5 + 0.5;
                float intensity = 0.5 + 0.5 * wave;
                
                vec3 normalColor = vec3(0.0, 1.0, 1.0);
                vec3 wrongColor = vec3(1.0, 0.0, 0.0);
                vec3 finalColor = mix(normalColor, wrongColor, isWrong);
                
                gl_FragColor = vec4(finalColor * intensity, texColor.a * 0.9);
            }
        `,
        transparent: true,
        side: THREE.DoubleSide
    });
}