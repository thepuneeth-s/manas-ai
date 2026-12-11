import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export class ParticlesSwarm {
    constructor(container, count = 20000) {
        this.count = count;
        this.container = container;
        this.speedMult = 1;
        
        // SETUP
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x000000, 0.01);
        this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2000);
        this.camera.position.set(0, 0, 100);
        
        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.container.appendChild(this.renderer.domElement);

        // POST PROCESSING
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.5, 0.4, 0.85);
        bloomPass.strength = 1.8; bloomPass.radius = 0.4; bloomPass.threshold = 0;
        this.composer.addPass(bloomPass);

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
        this.animate();
    }

    animate() {
        requestAnimationFrame(this.animate);
        const time = this.clock.getElapsedTime() * this.speedMult;
        
        if(this.material.uniforms && this.material.uniforms.uTime) {
            this.material.uniforms.uTime.value = time;
        }

        // API Stubs
        const PARAMS = {"scale":95,"width":18,"twist":1,"flow":2.4,"thickness":3.5,"ripple":2.2,"glow":1.35};
        const addControl = (id, l, min, max, val) => {
             return PARAMS[id] !== undefined ? PARAMS[id] : val;
        };
        const setInfo = () => {};
        const annotate = () => {};
        
        let THREE_LIB = THREE;
        const count = this.count; // Alias for user code
        
        for(let i=0; i<this.count; i++) {
            let target = this.target;
            let color = this.pColor;
            
            // INJECTED CODE
            const scale = addControl("scale", "Scale", 40, 180, 95);
            const width = addControl("width", "Strip Width", 6, 42, 18);
            const twist = addControl("twist", "Twist", 0.5, 2.0, 1.0);
            const flow = addControl("flow", "Energy Flow", 0.0, 6.0, 2.4);
            const thickness = addControl("thickness", "Thickness", 0.0, 12.0, 3.5);
            const ripple = addControl("ripple", "Ripple", 0.0, 8.0, 2.2);
            const glow = addControl("glow", "Glow", 0.2, 2.0, 1.35);
            
            const tau = 6.28318530718;
            
            // build an actual 2D particle grid across the strip
            const cols = Math.max(240, Math.floor(Math.sqrt(count) * 1.9));
            const rows = Math.max(32, Math.floor(count / cols));
            
            const ix = i % cols;
            const iy = ((i / cols) | 0) % rows;
            
            const uN = ix / (cols - 1);          // 0..1 around strip
            const vN = iy / (rows - 1);          // 0..1 across strip
            const u = uN * tau;
            const v = (vN - 0.5) * 2.0;          // -1..1 across width
            
            // animated Möbius phase
            const phase = time * 0.22;
            const halfTwist = 0.5 * twist * u + phase;
            
            // base Möbius surface
            const cosU = Math.cos(u);
            const sinU = Math.sin(u);
            const cosH = Math.cos(halfTwist);
            const sinH = Math.sin(halfTwist);
            
            // add thin volumetric shell so it reads as a surface, not a line
            const shell =
              thickness * 0.35 *
              Math.sin(u * 6.0 + time * 1.7) *
              Math.sin(v * 3.14159);
            
            // local strip radius from centerline
            const local = width * v + shell;
            
            // true Möbius parameterization
            let x = (scale + local * cosH) * cosU;
            let y = (scale + local * cosH) * sinU;
            let z = local * sinH;
            
            // Stark-like energy channels flowing along the strip
            const streamA = Math.sin(u * 10.0 - time * flow + v * 4.0);
            const streamB = Math.sin(u * 22.0 - time * flow * 1.7 - v * 7.0);
            const streamC = Math.cos(u * 5.0 + time * flow * 0.6 + v * 6.0);
            const energy = 0.5 * streamA + 0.3 * streamB + 0.2 * streamC;
            
            // field ripples that stay glued to surface
            const rr = ripple * (0.35 + 0.65 * Math.abs(v));
            x += cosU * energy * rr;
            y += sinU * energy * rr;
            z += 0.7 * energy * rr;
            
            // subtle breathing
            const breathe = 1.0 + 0.035 * Math.sin(time * 1.1);
            x *= breathe;
            y *= breathe;
            z *= breathe;
            
            // orient it more cinematically in view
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
            let xx = x * ctB - y * stB;
            yy = x * stB + y * ctB;
            x = xx;
            y = yy;
            
            target.set(x, y, z);
            
            // color: Avengers-lab look, not rainbow toy
            const lane = 0.5 + 0.5 * Math.sin(u * 14.0 - time * flow * 1.2 + v * 5.0);
            const core = Math.exp(-Math.abs(v) * 2.8);     // brighter near strip center
            const edge = Math.pow(Math.abs(v), 1.25);      // cooler edges
            const pulse = 0.5 + 0.5 * Math.sin(time * 2.1 + u * 8.0);
            
            const hue =
              0.56 +                 // cyan-blue base
              0.03 * lane -
              0.02 * edge;
            
            const sat =
              Math.min(1.0,
                0.75 +
                0.18 * lane +
                0.07 * pulse
              );
            
            let light =
              0.22 +
              glow * (0.34 * core + 0.28 * lane) +
              0.12 * pulse +
              0.10 * Math.abs(streamB);
            
            if (light > 0.98) light = 0.98;
            
            color.setHSL(hue, sat, light);
            
            if (i === 0) {
              setInfo(
                "Mobius Field",
                "A volumetric Möbius strip with Stark-style energy channels flowing across a non-orientable surface."
              );
              annotate("mobius", new THREE.Vector3(0, 0, 0), "Mobius Field");
            }
            
            // UPDATE
            this.positions[i].lerp(this.target, 0.1);
            this.dummy.position.copy(this.positions[i]);
            this.dummy.updateMatrix();
            this.mesh.setMatrixAt(i, this.dummy.matrix);
            this.mesh.setColorAt(i, this.pColor);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
        this.mesh.instanceColor.needsUpdate = true;
        
        this.composer.render();
    }
    
    dispose() {
        this.geometry.dispose();
        this.material.dispose();
        this.scene.remove(this.mesh);
        this.renderer.dispose();
    }
}