/* eslint-disable */
// @ts-nocheck
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export class ParticlesSwarm {
    constructor(container, count = 20000) {
        this.count = count;
        this.container = container;
        this.speedMult = 0.5; // slow down slightly for chat interface
        
        const width = container.clientWidth || window.innerWidth;
        const height = container.clientHeight || window.innerHeight;

        // SETUP
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x060607, 0.008);
        this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 2000);
        this.camera.position.set(0, 0, 140); // pull back a bit
        
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "default" });
        this.renderer.setClearColor(0x000000, 0); // transparent background so dark UI shows
        this.renderer.setSize(width, height);
        this.container.appendChild(this.renderer.domElement);
        this.renderer.domElement.style.position = 'absolute';
        this.renderer.domElement.style.top = '0';
        this.renderer.domElement.style.left = '0';
        this.renderer.domElement.style.zIndex = '-1';

        // POST PROCESSING
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 1.5, 0.4, 0.85);
        bloomPass.strength = 1.2; bloomPass.radius = 0.4; bloomPass.threshold = 0;
        this.composer.addPass(bloomPass);

        // OBJECTS
        this.dummy = new THREE.Object3D();
        this.color = new THREE.Color();
        this.target = new THREE.Vector3();
        this.pColor = new THREE.Color();
        
        this.geometry = new THREE.TetrahedronGeometry(0.20);
        this.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
        
        this.mesh = new THREE.InstancedMesh(this.geometry, this.material, this.count);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.mesh);
        
        this.positions = [];
        for(let i=0; i<this.count; i++) {
            this.positions.push(new THREE.Vector3((Math.random()-0.5)*100, (Math.random()-0.5)*100, (Math.random()-0.5)*100));
            this.mesh.setColorAt(i, this.color.setHex(0x00ff88)); // default
        }
        
        this.clock = new THREE.Clock();
        this.animate = this.animate.bind(this);
        this.frameId = requestAnimationFrame(this.animate);
        
        // Handle resize
        this.onResize = () => {
            const w = this.container.clientWidth;
            const h = this.container.clientHeight;
            this.renderer.setSize(w, h);
            this.composer.setSize(w, h);
            this.camera.aspect = w / h;
            this.camera.updateProjectionMatrix();
        };
        window.addEventListener('resize', this.onResize);
    }

    animate() {
        this.frameId = requestAnimationFrame(this.animate);
        const time = this.clock.getElapsedTime() * this.speedMult;
        
        if(this.material.uniforms && this.material.uniforms.uTime) {
            this.material.uniforms.uTime.value = time;
        }

        const count = this.count;
        const scale = 70; // Fit container nicely
        const twist = 2.5; 
        const flow = 0.5; // Flow slower for relaxing background
        const thickness = 6.5; 
        const bloomParams = 0.5;
        
        for(let i=0; i<this.count; i++) {
            let target = this.target;
            let color = this.pColor;
            
            const TAU = 6.283185307179586; const u = (i + 0.5) / count; const g = i * 0.6180339887498949; const band = g - Math.floor(g);
            const t = time * flow; const a = TAU * u; const s1 = Math.sin(a + t * 0.35); const c1 = Math.cos(a + t * 0.35); const s2 = Math.sin((a + t * 0.35) * 2.0); const c2 = Math.cos((a + t * 0.35) * 2.0);
            
            const den = 1.0 + s1 * s1; const r = scale / den;
            
            const bx = c1 * r; const by = s1 * c1 * r * 0.9; const bz = scale * 0.14 * Math.sin(a * 3.0 - t * 0.8) + scale * 0.08 * s2 * bloomParams;
            
            const phi = TAU * band + t * 0.75 + twist * Math.sin(a * 0.5 + t * 0.2); const halfTwist = 0.5 * (a + t * 0.35);
            const ring = thickness * ( 0.55 + 0.28 * Math.sin(a * 5.0 - t * 1.3) + 0.17 * Math.cos(a * 9.0 + t * 0.7) * bloomParams );
            
            const cp = Math.cos(phi); const sp = Math.sin(phi); const ch = Math.cos(halfTwist); const sh = Math.sin(halfTwist);
            
            const ox = ring * cp * ch; const oy = ring * sp; const oz = ring * cp * sh;
            const drift = 1.0 + 0.08 * Math.sin(a * 13.0 + t) + 0.05 * Math.cos(a * 21.0 - t * 1.7);
            
            target.set( (bx + ox + scale * 0.05 * Math.sin(phi * 2.0 + a * 4.0 + t)) * drift, (by + oy + scale * 0.04 * Math.cos(phi * 2.0 - a * 3.0 - t * 0.6)) * drift, (bz + oz + scale * 0.06 * Math.sin(a * 7.0 + phi - t * 0.5) * bloomParams) * drift );
            
            const h = band * 0.22 + 0.08 * Math.sin(a * 2.0 - t * 0.4) + 0.55 + 0.05 * s2; 
            const hue = h - Math.floor(h); 
            const sat = 0.75 + 0.2 * Math.abs(Math.sin(phi + a)); 
            const lit = 0.42 + 0.18 * Math.sin(phi - t * 0.3) + 0.08 * Math.cos(a * 6.0 + t);
            
            color.setHSL(hue, sat, lit);
            // Bias colors towards cyan/blue for Manas AI
            color.r *= 0.3; // Reduce red slightly
            color.g *= 1.2; // Boost Green
            color.b *= 1.5; // Boost Blue
            
            this.positions[i].lerp(this.target, 0.1);
            this.dummy.position.copy(this.positions[i]);
            this.dummy.updateMatrix();
            this.mesh.setMatrixAt(i, this.dummy.matrix);
            this.mesh.setColorAt(i, color);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.instanceColor.needsUpdate = true;
        this.composer.render();
    }
    
    dispose() {
        window.removeEventListener('resize', this.onResize);
        cancelAnimationFrame(this.frameId);
        this.geometry.dispose();
        this.material.dispose();
        this.scene.remove(this.mesh);
        this.renderer.dispose();
        if(this.container.contains(this.renderer.domElement)) {
            this.container.removeChild(this.renderer.domElement);
        }
    }
}
