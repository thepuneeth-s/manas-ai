/* eslint-disable */
// @ts-nocheck
import * as THREE from 'three';

export class MobiusRingSwarm {
    constructor(container, count = 15000) { 
        this.count = count;
        this.container = container;
        this.speedMult = 1;
        
        const width = container.clientWidth || 500;
        const height = container.clientHeight || 500;

        // SETUP
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 2000);
        this.camera.position.set(0, 0, 320); 
        
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "default" });
        this.renderer.setClearColor(0x000000, 0); 
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(width, height);
        this.renderer.domElement.style.position = 'absolute';
        this.renderer.domElement.style.top = '0';
        this.renderer.domElement.style.left = '0';
        this.renderer.domElement.style.zIndex = '-1';
        this.container.appendChild(this.renderer.domElement);

        // OBJECTS
        this.dummy = new THREE.Object3D();
        this.color = new THREE.Color();
        this.target = new THREE.Vector3();
        this.pColor = new THREE.Color();
        
        this.geometry = new THREE.TetrahedronGeometry(0.25);
        this.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
        
        this.mesh = new THREE.InstancedMesh(this.geometry, this.material, this.count);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.scene.add(this.mesh);
        
        this.positions = [];
        for(let i=0; i<this.count; i++) {
            this.positions.push(new THREE.Vector3((Math.random()-0.5)*100, (Math.random()-0.5)*100, (Math.random()-0.5)*100));
            this.mesh.setColorAt(i, this.color.setHex(0x00ff88));
        }
        
        this.clock = new THREE.Clock();
        this.animate = this.animate.bind(this);
        this.frameId = requestAnimationFrame(this.animate);

        this.onResize = () => {
            const w = this.container.clientWidth;
            const h = this.container.clientHeight;
            this.renderer.setSize(w, h);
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

        const PARAMS = {"scale":128,"width":23,"twist":1,"flow":2.4,"thickness":4.4,"ripple":2.8,"glow":1.35};
        const addControl = (id, l, min, max, val) => {
             return PARAMS[id] !== undefined ? PARAMS[id] : val;
        };
        const count = this.count;
        const tau = 6.28318530718;
        const cols = Math.max(240, Math.floor(Math.sqrt(count) * 1.9));
        const rows = Math.max(32, Math.floor(count / cols));

        const computePoint = (i) => {
            const ix = i % cols;
            const iy = ((i / cols) | 0) % rows;

            const uN = ix / (cols - 1);
            const vN = iy / (rows - 1);
            const u = uN * tau;
            const v = (vN - 0.5) * 2.0;

            const scale = addControl("scale", "Scale", 40, 180, 95);
            const width = addControl("width", "Strip Width", 6, 42, 18);
            const twist = addControl("twist", "Twist", 0.5, 2.0, 1.0);
            const flow = addControl("flow", "Energy Flow", 0.0, 6.0, 2.4);
            const thickness = addControl("thickness", "Thickness", 0.0, 12.0, 3.5);
            const ripple = addControl("ripple", "Ripple", 0.0, 8.0, 2.2);

            const phase = time * 0.22;
            const halfTwist = 0.5 * twist * u + phase;
            const cosU = Math.cos(u);
            const sinU = Math.sin(u);
            const cosH = Math.cos(halfTwist);
            const sinH = Math.sin(halfTwist);

            const shell =
              thickness * 0.35 *
              Math.sin(u * 6.0 + time * 1.7) *
              Math.sin(v * 3.14159);

            const local = width * v + shell;
            let x = (scale + local * cosH) * cosU;
            let y = (scale + local * cosH) * sinU;
            let z = local * sinH;

            const streamA = Math.sin(u * 10.0 - time * flow + v * 4.0);
            const streamB = Math.sin(u * 22.0 - time * flow * 1.7 - v * 7.0);
            const streamC = Math.cos(u * 5.0 + time * flow * 0.6 + v * 6.0);
            const energy = 0.5 * streamA + 0.3 * streamB + 0.2 * streamC;

            const rr = ripple * (0.35 + 0.65 * Math.abs(v));
            x += cosU * energy * rr;
            y += sinU * energy * rr;
            z += 0.7 * energy * rr;

            const breathe = 1.0 + 0.035 * Math.sin(time * 1.1);
            x *= breathe;
            y *= breathe;
            z *= breathe;

            const tiltA = 0.78;
            const ctA = Math.cos(tiltA);
            const stA = Math.sin(tiltA);
            let yy = y * ctA - z * stA;
            let zz = y * stA + z * ctA;
            y = yy;
            z = zz;

            const tiltB = time * 0.08 + 0.35;
            const ctB = Math.cos(tiltB);
            const stB = Math.sin(tiltB);
            const xx = x * ctB - y * stB;
            yy = x * stB + y * ctB;
            x = xx;
            y = yy;

            const lane = 0.5 + 0.5 * Math.sin(u * 14.0 - time * flow * 1.2 + v * 5.0);
            const core = Math.exp(-Math.abs(v) * 2.8);
            const edge = Math.pow(Math.abs(v), 1.25);
            const pulse = 0.5 + 0.5 * Math.sin(time * 2.1 + u * 8.0);

            const hue = 0.56 + 0.03 * lane - 0.02 * edge;
            const sat = Math.min(1.0, 0.75 + 0.18 * lane + 0.07 * pulse);
            const glow = addControl("glow", "Glow", 0.2, 2.0, 1.35);
            let light = 0.22 + glow * (0.34 * core + 0.28 * lane) + 0.12 * pulse + 0.10 * Math.abs(streamB);
            if (light > 0.98) light = 0.98;

            return { x, y, z, hue, sat, light };
        };

        // Center correction: sample average ring position and subtract offset.
        let cx = 0;
        let cy = 0;
        let cz = 0;
        let sampleCount = 0;
        const sampleStep = Math.max(1, Math.floor(count / 420));
        for (let i = 0; i < count; i += sampleStep) {
            const p = computePoint(i);
            cx += p.x;
            cy += p.y;
            cz += p.z;
            sampleCount++;
        }
        if (sampleCount > 0) {
            cx /= sampleCount;
            cy /= sampleCount;
            cz /= sampleCount;
        }

        for(let i=0; i<count; i++) {
            const target = this.target;
            const color = this.pColor;
            const p = computePoint(i);

            target.set(p.x - cx, p.y - cy, p.z - cz);
            color.setHSL(p.hue, p.sat, p.light);
            
            // UPDATE
            this.positions[i].lerp(this.target, 0.1);
            this.dummy.position.copy(this.positions[i]);
            this.dummy.updateMatrix();
            this.mesh.setMatrixAt(i, this.dummy.matrix);
            this.mesh.setColorAt(i, color);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.instanceColor.needsUpdate = true;
        
        this.renderer.render(this.scene, this.camera);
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
