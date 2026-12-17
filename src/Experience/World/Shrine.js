import * as THREE from 'three/webgpu'
import { uv, time, uniform, vec2, vec3, vec4, float, pow, mix, smoothstep, sin, cos, abs, dot, normalView, length, oneMinus, clamp, TWO_PI, mx_noise_float, mx_fractal_noise_float, rotateUV, positionLocal, positionViewDirection} from 'three/tsl'
import Experience from '../Experience.js'

export default class Shrine
{
    constructor()
    {
        this.experience = new Experience()
        this.scene = this.experience.scene
        this.time = this.experience.time
        this.resources = this.experience.resources
        this.debug = this.experience.debug

        this.debugFolder = this.debug.gui.addFolder('Shrine')

        this.setModel()
    }

inspectInstances()
{
    const groups = new Map() // geometry uuid -> { name, meshes: [] }
    let instancedMeshes = 0

    this.model.traverse((child) =>
    {
        if(child.isInstancedMesh)
        {
            instancedMeshes++
            console.log('InstancedMesh:', child.name, 'count =', child.count)
        }

        if(child.isMesh)
        {
            const key = child.geometry.uuid

            if(!groups.has(key))
                groups.set(key, { geometryName: child.geometry.name, meshes: [] })

            groups.get(key).meshes.push(child.name)
        }
    })

    console.log('InstancedMesh objects:', instancedMeshes)

    for(const [uuid, group] of groups)
    {
        console.log(
            `${group.meshes.length}x shares geometry ${uuid} (${group.geometryName || 'unnamed'})`,
            group.meshes
        )
    }
}

    setModel()
    {
        this.model = this.resources.items.shrineModel.scene

        this.model.traverse((child) =>
        {
            if(child.isMesh && child.name === 'brazier-fire-lights')
            {
                child.material.name = 'brazier-fire-lights-emissive'
            }
        })

        this.model.scale.setScalar(0.25)
        this.scene.add(this.model)

        this.inspectInstances() 

        this.debugFolder.add(this.model.position, 'y', -5, 5, 0.01).name('positionY')
        this.debugFolder.add(this.model.rotation, 'y', -Math.PI, Math.PI, 0.01).name('rotationY')
        this.debugFolder.add(this.model.scale, 'x', 0.1, 5, 0.01).name('scale')
        .onChange((v) => this.model.scale.setScalar(v))

        this.setFire()
        this.setCrackGlow()
        this.setFountainWater()
        this.setSwordBeam()
        this.setSwordMaterial()
        this.setSwordAnimation()
    }

setFire()
{
    const fireMesh = this.model.getObjectByName('brazier-fire-lights')
    if(!fireMesh) return

    // Uniforms (tweakable from lil-gui)
    this.fire = {
        speed: uniform(2.0),
        noiseScale: uniform(5.0),
        heightScale: uniform(4.0),
        brightness: uniform(20.0),
        flipV: uniform(1), // 1 = uv.y runs top->bottom (glTF); 0 = bottom->top
        colorBase: uniform(new THREE.Color('#8e7aff')),
        colorMid: uniform(new THREE.Color('#105cff')),
        colorTop: uniform(new THREE.Color('#00074a')),
        fadeStart: uniform(0.45), // height where the fade begins (0 = bottom, 1 = top)
    }
    const f = this.fire

    // 0 at the bottom of the strip, 1 at the top
    fireMesh.geometry.computeBoundingBox()
    const box = fireMesh.geometry.boundingBox
    const minY = box.min.y
    const sizeY = box.max.y - box.min.y

    const height = positionLocal.y.sub(minY).div(sizeY)

    // Sample noise on a circle so the ring has no seam, then scroll upward
    const angle = uv().x.mul(TWO_PI)
    const noiseCoord = vec3(
        cos(angle).mul(f.noiseScale),
        sin(angle).mul(f.noiseScale),
        height.mul(f.heightScale).sub(time.mul(f.speed))
    )
    const noise = mx_noise_float(noiseCoord).mul(0.5).add(0.5) // 0..1

    // Flame body: strongest at the bottom, eaten away toward the top by the noise
    const flame = smoothstep(height, height.add(0.35), noise.mul(1.2).sub(0.1))
    const topFade = oneMinus(smoothstep(f.fadeStart, 1.0, height))
    const intensity = clamp(flame, 0, 1).mul(topFade)

    // Color ramp: yellow at the base, orange in the middle, dark red at the tip
    const ramp = mix(
        mix(f.colorBase, f.colorMid, smoothstep(0.0, 0.5, height)),
        f.colorTop,
        smoothstep(0.5, 1.0, height)
    )

    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
    })
    material.name = 'brazier-fire-lights-emissive'
    material.colorNode = vec4(ramp.mul(f.brightness), intensity)  // see note below
    material.opacityNode = intensity

    fireMesh.material = material

    // Debug controls
    const folder = this.debugFolder.addFolder('fire')
    folder.add(f.speed, 'value', 0, 5, 0.01).name('speed')
    folder.add(f.noiseScale, 'value', 0.2, 8, 0.01).name('noiseScale')
    folder.add(f.heightScale, 'value', 0.2, 8, 0.01).name('heightScale')
    folder.add(f.brightness, 'value', 0, 30, 0.1).name('brightness')
    folder.add(f.flipV, 'value', { 'top->bottom': 1, 'bottom->top': 0 }).name('uvDirection')
    folder.addColor(f.colorBase, 'value').name('colorBase')
    folder.addColor(f.colorMid, 'value').name('colorMid')
    folder.addColor(f.colorTop, 'value').name('colorTop')
    folder.add(f.fadeStart, 'value', 0, 0.95, 0.01).name('fadeStart')
}

setCrackGlow()
{
    const mesh = this.model.getObjectByName('crack-stone-glow-lights')
    if(!mesh) return

    mesh.geometry.computeBoundingBox()
    const box = mesh.geometry.boundingBox
    const minY = box.min.y
    const sizeY = box.max.y - box.min.y

    this.crack = {
        brightness: uniform(12.5),
        fadePower: uniform(2),     // higher = glow hugs the bottom more
        streakScale: uniform(5.0),   // density of vertical light streaks
        streakSoftness: uniform(0.3),
        baseGlow: uniform(0.375),      // minimum glow between streaks
        sparkleScale: uniform(12.5),
        sparkleSpeed: uniform(0.8),
        flicker: uniform(0.5),       // 0 = steady, 1 = full flicker
        colorBottom: uniform(new THREE.Color('#ff6d1f')),
        colorTop: uniform(new THREE.Color('#ff4000')),
        streakSpeed: uniform(0.5),    // how fast the streak pattern morphs
        pulseSpeed: uniform(0.625),      // speed of light pulses rising up the cracks
        pulseFrequency: uniform(3.0),  // number of pulses along the height
        pulseAmount: uniform(0.5),     // 0 = no pulse, 1 = strong pulse

    }
    const c = this.crack

    // 0 at the bottom of the mesh, 1 at the top (from vertex position, not UVs)
    const height = positionLocal.y.sub(minY).div(sizeY)
    const fade = pow(oneMinus(height), c.fadePower)

    // Vertical streaks: noise that varies across x/z but hardly at all along y
    const streakNoise = mx_noise_float(vec3(
        positionLocal.x.mul(c.streakScale),
        positionLocal.y.mul(0.4).sub(time.mul(c.streakSpeed)),
        positionLocal.z.mul(c.streakScale)
    )).mul(0.5).add(0.5)
    const streak = smoothstep(
        float(0.5).sub(c.streakSoftness),
        float(0.5).add(c.streakSoftness),
        streakNoise
    )
    const streakMask = mix(c.baseGlow, 1, streak)

    // Glimmer: 3D noise that drifts over time
    const sparkleNoise = mx_noise_float(vec3(
        positionLocal.x.mul(c.sparkleScale),
        positionLocal.y.mul(c.sparkleScale),
        positionLocal.z.mul(c.sparkleScale).add(time.mul(c.sparkleSpeed))
    )).mul(0.5).add(0.5)
    const glimmer = mix(oneMinus(c.flicker), 1, sparkleNoise)

    const pulseWave = sin(height.mul(c.pulseFrequency).mul(TWO_PI).sub(time.mul(c.pulseSpeed).mul(TWO_PI)))
        .mul(0.5).add(0.5)
    const pulse = mix(oneMinus(c.pulseAmount), 1, pulseWave)

    const intensity = clamp(fade.mul(streakMask).mul(glimmer).mul(pulse), 0, 1)
    const colour = mix(c.colorTop, c.colorBottom, fade)

    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
    })
    material.name = 'crack-stone-glow-lights-emissive'
    material.colorNode = colour.mul(c.brightness)
    material.opacityNode = intensity

    mesh.material = material

    // Debug controls
    const folder = this.debugFolder.addFolder('crackGlow')
    folder.add(c.brightness, 'value', 0, 30, 0.1).name('brightness')
    folder.add(c.fadePower, 'value', 0.2, 5, 0.01).name('fadePower')
    folder.add(c.streakScale, 'value', 0.5, 30, 0.1).name('streakScale')
    folder.add(c.streakSoftness, 'value', 0.02, 0.5, 0.01).name('streakSoftness')
    folder.add(c.baseGlow, 'value', 0, 1, 0.01).name('baseGlow')
    folder.add(c.sparkleScale, 'value', 0.5, 30, 0.1).name('sparkleScale')
    folder.add(c.sparkleSpeed, 'value', 0, 4, 0.01).name('sparkleSpeed')
    folder.add(c.flicker, 'value', 0, 1, 0.01).name('flicker')
    folder.addColor(c.colorBottom, 'value').name('colorBottom')
    folder.addColor(c.colorTop, 'value').name('colorTop')
    folder.add(c.streakSpeed, 'value', 0, 2, 0.01).name('streakSpeed')
    folder.add(c.pulseSpeed, 'value', 0, 3, 0.01).name('pulseSpeed')
    folder.add(c.pulseFrequency, 'value', 0.5, 10, 0.1).name('pulseFrequency')
    folder.add(c.pulseAmount, 'value', 0, 1, 0.01).name('pulseAmount')
}

setFountainWater()
{
    const mesh = this.model.getObjectByName('fountain-water-lights')
    if(!mesh) return

    mesh.geometry.computeBoundingBox()
    const box = mesh.geometry.boundingBox
    const maxRadius = Math.max(box.max.x, box.max.z)

    this.fountain = {
        baseBrightness: uniform(0.25),
        glowBrightness: uniform(8.8),
        scale: uniform(1.25),          // pattern size (plane is ~14 units wide)
        flowSpeed: uniform(0.125),      // loops per second (0.08 = ~12.5 second loop)
        loopRadius: uniform(0.25),      // size of the loop path; larger = more movement
        swirlAmount: uniform(0.0),     // max twist in radians
        warp: uniform(2.0),            // how much the flow bends the pattern
        veinSharpness: uniform(12.0),   // higher = thinner glowing lines
        veinStrength: uniform(3.0),
        rippleFrequency: uniform(3.5),
        rippleSpeed: uniform(3.0),
        rippleStrength: uniform(1.0),
        sparkleScale: uniform(10.0),
        sparkleAmount: uniform(2.5),
        rimStrength: uniform(2.5),
        colorDeep: uniform(new THREE.Color('#000000')),
        colorMid: uniform(new THREE.Color('#1698e9')),
        colorBright: uniform(new THREE.Color('#004cff')),
        colorMagic: uniform(new THREE.Color('#2b00ff'))
    }
    const w = this.fountain

    const p = positionLocal.xz
    const radius = length(p)
    const radial = radius.div(maxRadius) // 0 at center, 1 at rim

    // Phase advances 0 -> 2π once per loop
    const phase = time.mul(w.flowSpeed).mul(TWO_PI)

    // Bounded swirl: twists back and forth instead of winding up
    const swirlAngle = sin(phase).mul(w.swirlAmount).mul(oneMinus(radial).add(0.3))
    const q = rotateUV(p, swirlAngle, vec2(0, 0)).mul(w.scale)

    // Flow: travel in a circle through noise space, so the pattern repeats exactly.
    // The second layer goes around twice in the other direction; the loop still closes.
    const offset1 = vec2(cos(phase), sin(phase)).mul(w.loopRadius)
    const offset2 = vec2(cos(phase.mul(2)), sin(phase.mul(2)).negate()).mul(w.loopRadius)

    const qf = q.add(offset1)

    // Domain warp: bend the coordinates with noise so the flow looks liquid
    const warpNoise = vec2(
        mx_noise_float(vec3(qf.x, qf.y, 0.0)),
        mx_noise_float(vec3(qf.y.add(5.2), qf.x.add(1.3), 7.0))
    )
    const wq = qf.add(warpNoise.mul(w.warp))

    // Two layers of ridged noise give thin glowing veins, like caustics
    const n1 = mx_noise_float(vec3(wq.x, wq.y, 3.0))
    const n2 = mx_noise_float(vec3(
        wq.x.mul(2.1).add(3.7).add(offset2.x),
        wq.y.mul(2.1).sub(1.9).add(offset2.y),
        10.0
    ))
    const ridge1 = pow(oneMinus(abs(n1)), w.veinSharpness)
    const ridge2 = pow(oneMinus(abs(n2)), w.veinSharpness)
    const veins = ridge1.add(ridge2.mul(0.5)).mul(w.veinStrength)

    // Ripples travelling outward from the center
    const ripple = sin(radius.mul(w.rippleFrequency).sub(time.mul(w.rippleSpeed)))
        .mul(0.5).add(0.5)
        .mul(w.rippleStrength)
        .mul(oneMinus(radial))

    // Twinkling sparkles: threshold a high-frequency noise that changes over time
    const sparkleNoise = mx_noise_float(vec3(
        p.x.mul(w.sparkleScale),
        p.y.mul(w.sparkleScale),
        time.mul(0.6)
    )).mul(0.5).add(0.5)
    const sparkle = smoothstep(0.75, 0.95, sparkleNoise).mul(w.sparkleAmount)

    // Base color: deep blue to mid blue, with slow purple "magic" patches
    const depthMix = clamp(n1.mul(0.5).add(0.5), 0, 1)
    const base = mix(w.colorDeep, w.colorMid, depthMix)
    const magicNoise = mx_noise_float(vec3(
        q.x.mul(0.5).add(cos(phase).mul(0.3)),
        q.y.mul(0.5).add(sin(phase).mul(0.3)),
        20.0
    )).mul(0.5).add(0.5)
    const magicMix = smoothstep(0.3, 0.8, magicNoise).mul(0.5)
    const tinted = mix(base, w.colorMagic, magicMix)

    // Rim glow where the water meets the fountain wall
    const rim = smoothstep(0.75, 1.0, radial).mul(w.rimStrength)

    const glow = veins.add(ripple).add(sparkle).add(rim)

    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
    material.name = 'fountain-water-lights-emissive'
    material.colorNode = tinted.mul(w.baseBrightness)
        .add(w.colorBright.mul(glow).mul(w.glowBrightness))

    mesh.material = material

    // Debug controls
    const folder = this.debugFolder.addFolder('fountainWater')
    folder.add(w.baseBrightness, 'value', 0, 3, 0.01).name('baseBrightness')
    folder.add(w.glowBrightness, 'value', 0, 15, 0.1).name('glowBrightness')
    folder.add(w.scale, 'value', 0.05, 2, 0.01).name('scale')
    folder.add(w.flowSpeed, 'value', 0, 0.5, 0.005).name('flowSpeed')
    folder.add(w.loopRadius, 'value', 0, 3, 0.01).name('loopRadius')
    folder.add(w.swirlAmount, 'value', 0, 2, 0.01).name('swirlAmount')
    folder.add(w.warp, 'value', 0, 2, 0.01).name('warp')
    folder.add(w.veinSharpness, 'value', 1, 12, 0.1).name('veinSharpness')
    folder.add(w.veinStrength, 'value', 0, 3, 0.01).name('veinStrength')
    folder.add(w.rippleFrequency, 'value', 0.1, 4, 0.01).name('rippleFrequency')
    folder.add(w.rippleSpeed, 'value', 0, 4, 0.01).name('rippleSpeed')
    folder.add(w.rippleStrength, 'value', 0, 1, 0.01).name('rippleStrength')
    folder.add(w.sparkleScale, 'value', 0.5, 12, 0.1).name('sparkleScale')
    folder.add(w.sparkleAmount, 'value', 0, 3, 0.01).name('sparkleAmount')
    folder.add(w.rimStrength, 'value', 0, 3, 0.01).name('rimStrength')
    folder.addColor(w.colorDeep, 'value').name('colorDeep')
    folder.addColor(w.colorMid, 'value').name('colorMid')
    folder.addColor(w.colorBright, 'value').name('colorBright')
    folder.addColor(w.colorMagic, 'value').name('colorMagic')
}

setSwordBeam()
{
    const mesh = this.model.getObjectByName('sword-beam-light')
    if(!mesh) return

    mesh.geometry.computeBoundingBox()
    const box = mesh.geometry.boundingBox
    const minY = box.min.y
    const sizeY = box.max.y - box.min.y
    const beamRadius = box.max.x

    this.beam = {
        brightness: uniform(1.5),
        opacity: uniform(0.5),         // overall strength
        centerOpacity: uniform(0.1),  // how see-through the middle is (sword visibility)
        edgePower: uniform(1.0),       // higher = brightness hugs the edges more
        topFalloff: uniform(5.0),      // higher = beam fades out sooner going up
        bottomFade: uniform(0.1),     // fade-in height at the base (fraction of beam)
        streakScale: uniform(3.75),     // streaks around the beam
        verticalScale: uniform(3.75),   // streak length (lower = longer)
        streakSpeed: uniform(1.25),     // upward drift of the streaks
        streakFloor: uniform(0.375),    // minimum brightness between streaks
        bandFrequency: uniform(5.0),   // bright bands travelling up the beam
        bandSpeed: uniform(1.0),
        bandAmount: uniform(0.0),
        pulseSpeed: uniform(0.5),
        pulseAmount: uniform(0.5),
        baseBoost: uniform(1.5),       // extra brightness near the base
        colorCore: uniform(new THREE.Color('#6e6bff')),
        colorEdge: uniform(new THREE.Color('#0033ff'))
    }
    const b = this.beam

    // 0 at the bottom of the beam, 1 at the top
    const height = positionLocal.y.sub(minY).div(sizeY)

    // Vertical fade: soft start at the base, long fade-out toward the top
    const fadeIn = smoothstep(0.0, b.bottomFade, height)
    const fadeOut = pow(oneMinus(smoothstep(0.0, 1.0, height)), b.topFalloff)
    const heightFade = fadeIn.mul(fadeOut)

    // View-angle term: 0 where the wall faces the camera, 1 at the silhouette
    const facing = abs(dot(normalView, positionViewDirection))
    const fresnel = pow(oneMinus(facing), b.edgePower)

    // Streaks: noise on the ring (using the XZ direction, so there is no seam),
    // stretched vertically and drifting upward
    const dir = positionLocal.xz.div(beamRadius)
    const streakNoise = mx_noise_float(vec3(
        dir.x.mul(b.streakScale),
        dir.y.mul(b.streakScale),
        height.mul(b.verticalScale).sub(time.mul(b.streakSpeed))
    )).mul(0.5).add(0.5)
    const streak = smoothstep(0.3, 0.8, streakNoise)
    const pattern = mix(b.streakFloor, 1, streak)

    // Bright bands rising up the beam
    const bandWave = sin(
        height.mul(b.bandFrequency).mul(TWO_PI).sub(time.mul(b.bandSpeed).mul(TWO_PI))
    ).mul(0.5).add(0.5)
    const bands = mix(oneMinus(b.bandAmount), 1, bandWave)

    // Slow overall pulse
    const pulseWave = sin(time.mul(b.pulseSpeed).mul(TWO_PI)).mul(0.5).add(0.5)
    const pulse = mix(oneMinus(b.pulseAmount), 1, pulseWave)

    // Final alpha: see-through in the center, brighter toward the edges
    const alpha = clamp(
        mix(b.centerOpacity, 1, fresnel)
            .mul(pattern).mul(bands).mul(pulse).mul(heightFade).mul(b.opacity),
        0, 1
    )

    // Color: pale core, saturated blue edge, extra intensity near the base
    const colour = mix(b.colorCore, b.colorEdge, fresnel)
        .mul(oneMinus(height).mul(b.baseBoost).add(1))

    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending
    })
    material.name = 'sword-beam-light-emissive'
    material.colorNode = colour.mul(b.brightness)
    material.opacityNode = alpha

    mesh.material = material

    // Debug controls
    const folder = this.debugFolder.addFolder('swordBeam')
    folder.add(b.brightness, 'value', 0, 20, 0.1).name('brightness')
    folder.add(b.opacity, 'value', 0, 1, 0.01).name('opacity')
    folder.add(b.centerOpacity, 'value', 0, 1, 0.01).name('centerOpacity')
    folder.add(b.edgePower, 'value', 0.2, 8, 0.01).name('edgePower')
    folder.add(b.topFalloff, 'value', 0.2, 6, 0.01).name('topFalloff')
    folder.add(b.bottomFade, 'value', 0.001, 0.2, 0.001).name('bottomFade')
    folder.add(b.streakScale, 'value', 0.2, 10, 0.01).name('streakScale')
    folder.add(b.verticalScale, 'value', 0.5, 30, 0.1).name('verticalScale')
    folder.add(b.streakSpeed, 'value', 0, 3, 0.01).name('streakSpeed')
    folder.add(b.streakFloor, 'value', 0, 1, 0.01).name('streakFloor')
    folder.add(b.bandFrequency, 'value', 0, 30, 0.1).name('bandFrequency')
    folder.add(b.bandSpeed, 'value', 0, 3, 0.01).name('bandSpeed')
    folder.add(b.bandAmount, 'value', 0, 1, 0.01).name('bandAmount')
    folder.add(b.pulseSpeed, 'value', 0, 2, 0.01).name('pulseSpeed')
    folder.add(b.pulseAmount, 'value', 0, 1, 0.01).name('pulseAmount')
    folder.add(b.baseBoost, 'value', 0, 5, 0.01).name('baseBoost')
    folder.addColor(b.colorCore, 'value').name('colorCore')
    folder.addColor(b.colorEdge, 'value').name('colorEdge')
    folder.add(mesh, 'visible').name('showBeam')
}

setSwordMaterial()
{
    const blade = this.model.getObjectByName('sword-blade')
    if(!blade) return

    const parts = ['sword-blade', 'sword-hilt', 'sword-handle']
        .map((name) => this.model.getObjectByName(name))
        .filter(Boolean)

    this.sword = {
        nebulaStrength: uniform(1.5),
        brightness: uniform(2.5),
        scale: uniform(2.0),           // nebula size
        warp: uniform(1.0),            // how much the nebula swirls
        flowSpeed: uniform(0.25),
        parallax: uniform(0.375),       // pattern shift when the camera moves
        starScale: uniform(10.0),
        starThreshold: uniform(0.75),  // higher = fewer stars
        starBrightness: uniform(5.0),
        twinkleSpeed: uniform(1.25),
        lineFrequency: uniform(5.0),
        lineSpeed: uniform(1.5),
        lineStrength: uniform(0.25),
        rimPower: uniform(2.5),
        rimStrength: uniform(2.0),
        colorBase: uniform(new THREE.Color('#000000')),
        colorDeep: uniform(new THREE.Color('#000000')),
        colorViolet: uniform(new THREE.Color('#0008ff')),
        colorCyan: uniform(new THREE.Color('#ff00bb')),
        colorMagenta: uniform(new THREE.Color('#00b3ff')),
        colorStar: uniform(new THREE.Color('#00ff9d')),
        colorRim: uniform(new THREE.Color('#0040ff'))
    }
    const s = this.sword

    this.swordMaterials = []

    const createMaterial = (offset) =>
    {
        // Shared "sword space": blade-local position, so all three parts line up
        const p = positionLocal.add(vec3(offset.x, offset.y, offset.z))

        // Parallax: shift the sampling point slightly with the view direction
        const parallax = positionViewDirection.xy.mul(s.parallax)
        const coord = p.mul(s.scale).add(vec3(parallax.x, parallax.y, 0))

        // Nebula: warped fractal noise, two layers, slowly drifting
        const t = time.mul(s.flowSpeed)
        const warpNoise = mx_fractal_noise_float(coord.add(vec3(0, 0, t)), 3, 2, 0.5, 1)
        const warped = coord.add(
            vec3(warpNoise, warpNoise.mul(0.7), warpNoise.mul(0.4)).mul(s.warp)
        )
        const n1 = clamp(
            mx_fractal_noise_float(warped.add(vec3(0, 0, t)), 4, 2, 0.5, 1).mul(0.5).add(0.5),
            0, 1
        )
        const n2 = clamp(
            mx_fractal_noise_float(
                warped.mul(1.7).add(vec3(7.3, 1.1, t.mul(-0.8))), 3, 2, 0.5, 1
            ).mul(0.5).add(0.5),
            0, 1
        )

        const baseNebula = mix(s.colorDeep, s.colorViolet, smoothstep(0.25, 0.75, n1))
        const accent = mix(s.colorCyan, s.colorMagenta, n2)
        const nebula = mix(baseNebula, accent, smoothstep(0.55, 0.85, n2).mul(0.8))

        // Stars: thresholded high-frequency noise that changes over time (twinkle)
        const starNoise = mx_noise_float(
            p.mul(s.starScale).add(vec3(0, 0, time.mul(s.twinkleSpeed)))
        ).mul(0.5).add(0.5)
        const stars = smoothstep(s.starThreshold, s.starThreshold.add(0.06), starNoise)

        // Energy lines travelling along the sword, wobbled by the nebula
        const lineWave = sin(
            p.y.mul(s.lineFrequency).sub(time.mul(s.lineSpeed)).add(n1.mul(2.0))
        ).mul(0.5).add(0.5)
        const lines = pow(lineWave, 12).mul(s.lineStrength)

        // Rim glow: stronger at glancing angles
        const facing = abs(dot(normalView, positionViewDirection))
        const rim = pow(oneMinus(facing), s.rimPower).mul(s.rimStrength)

        const emissive = nebula.mul(s.nebulaStrength)
            .add(s.colorStar.mul(stars).mul(s.starBrightness))
            .add(s.colorCyan.mul(lines))
            .add(s.colorRim.mul(rim))

        const material = new THREE.MeshStandardNodeMaterial({
            metalness: 0.85,
            roughness: 0.25
        })
        material.name = 'sword-material'
        material.colorNode = mix(s.colorBase, nebula, 0.15)
        material.emissiveNode = emissive.mul(s.brightness)

        this.swordMaterials.push(material)
        return material
    }

    // The hilt and handle are children of the blade, so their own position is
    // already the offset from the blade; the blade itself has no offset.
    for(const part of parts)
    {
        const offset = part === blade ? new THREE.Vector3() : part.position.clone()
        part.material = createMaterial(offset)
    }

    // Debug controls
    const folder = this.debugFolder.addFolder('sword')
    const surface = { metalness: 0.85, roughness: 0.25 }
    folder.add(surface, 'metalness', 0, 1, 0.01).onChange((v) =>
    {
        for(const m of this.swordMaterials) m.metalness = v
    })
    folder.add(surface, 'roughness', 0, 1, 0.01).onChange((v) =>
    {
        for(const m of this.swordMaterials) m.roughness = v
    })
    folder.add(s.brightness, 'value', 0, 8, 0.01).name('brightness')
    folder.add(s.nebulaStrength, 'value', 0, 3, 0.01).name('nebulaStrength')
    folder.add(s.scale, 'value', 0.1, 3, 0.01).name('scale')
    folder.add(s.warp, 'value', 0, 2, 0.01).name('warp')
    folder.add(s.flowSpeed, 'value', 0, 0.5, 0.005).name('flowSpeed')
    folder.add(s.parallax, 'value', 0, 1.5, 0.01).name('parallax')
    folder.add(s.starScale, 'value', 2, 40, 0.1).name('starScale')
    folder.add(s.starThreshold, 'value', 0.5, 0.95, 0.005).name('starThreshold')
    folder.add(s.starBrightness, 'value', 0, 10, 0.1).name('starBrightness')
    folder.add(s.twinkleSpeed, 'value', 0, 3, 0.01).name('twinkleSpeed')
    folder.add(s.lineFrequency, 'value', 0.2, 12, 0.1).name('lineFrequency')
    folder.add(s.lineSpeed, 'value', 0, 4, 0.01).name('lineSpeed')
    folder.add(s.lineStrength, 'value', 0, 4, 0.01).name('lineStrength')
    folder.add(s.rimPower, 'value', 0.5, 8, 0.01).name('rimPower')
    folder.add(s.rimStrength, 'value', 0, 4, 0.01).name('rimStrength')
    folder.addColor(s.colorBase, 'value').name('colorBase')
    folder.addColor(s.colorDeep, 'value').name('colorDeep')
    folder.addColor(s.colorViolet, 'value').name('colorViolet')
    folder.addColor(s.colorCyan, 'value').name('colorCyan')
    folder.addColor(s.colorMagenta, 'value').name('colorMagenta')
    folder.addColor(s.colorStar, 'value').name('colorStar')
    folder.addColor(s.colorRim, 'value').name('colorRim')
}

setSwordAnimation()
{
    const blade = this.model.getObjectByName('sword-blade')
    if(!blade) return

    this.swordBlade = blade
    this.swordAnim = {
        baseY: blade.position.y,   // the position it has in the file
        offsetY: 2.5,                // GUI offset on top of that
        rotationSpeed: 1.0,        // radians per second
        bobAmount: 0.125,           // height of the bob, in model units
        bobSpeed: 0.375,             // bobs per second
        angle: blade.rotation.y,
        bobPhase: 0
    }
    const a = this.swordAnim

    const folder = this.debugFolder.addFolder('swordAnimation')
    folder.add(a, 'offsetY', -10, 10, 0.01).name('offsetY')
    folder.add(a, 'rotationSpeed', -3, 3, 0.01).name('rotationSpeed')
    folder.add(a, 'bobAmount', 0, 2, 0.01).name('bobAmount')
    folder.add(a, 'bobSpeed', 0, 2, 0.01).name('bobSpeed')
}


    update()
    {
        if(!this.swordAnim) return

        const a = this.swordAnim
        const dt = Math.min(this.time.delta, 100) / 1000 // seconds, capped after a tab switch

        a.angle = (a.angle + a.rotationSpeed * dt) % (Math.PI * 2)
        a.bobPhase = (a.bobPhase + a.bobSpeed * dt * Math.PI * 2) % (Math.PI * 2)

        this.swordBlade.rotation.y = a.angle
        this.swordBlade.position.y = a.baseY + a.offsetY + Math.sin(a.bobPhase) * a.bobAmount
    }
}