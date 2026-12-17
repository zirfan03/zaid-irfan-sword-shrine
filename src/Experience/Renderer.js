import * as THREE from 'three/webgpu'
import { pass } from 'three/tsl'
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js'
import Experience from './Experience.js'

export default class Renderer
{
    constructor()
    {
        this.experience = new Experience()
        this.debug = this.experience.debug
        this.canvas = this.experience.canvas
        this.sizes = this.experience.sizes
        this.scene = this.experience.scene
        this.camera = this.experience.camera

        this.ready = false

        this.setInstance()
    }

    async setInstance()
    {
        this.instance = new THREE.WebGPURenderer({
            canvas: this.canvas,
            antialias: true
        })
        this.instance.toneMapping = THREE.ACESFilmicToneMapping
        this.instance.toneMappingExposure = 1
        this.instance.setSize(this.sizes.width, this.sizes.height)
        this.instance.setPixelRatio(this.sizes.pixelRatio)

        await this.instance.init()

        this.renderPipeline = new THREE.RenderPipeline(this.instance)

        const scenePass = pass(this.scene, this.camera.instance)
        const sceneColor = scenePass.getTextureNode('output')

        this.bloomPass = bloom(sceneColor, 0.125, 0.375, 0.125) // strength, radius, threshold
        this.renderPipeline.outputNode = sceneColor.add(this.bloomPass)

        this.debugFolder = this.debug.gui.addFolder('bloom')

        this.debugFolder.add(this.bloomPass.strength, 'value', 0, 3, 0.01).name('strength')
        this.debugFolder.add(this.bloomPass.radius, 'value', 0, 1, 0.01).name('radius')
        this.debugFolder.add(this.bloomPass.threshold, 'value', 0, 2, 0.01).name('threshold')
        this.debugFolder.add(this.instance, 'toneMappingExposure', 0, 3, 0.01).name('exposure')

        
        this.ready = true
    }

    resize()
    {
        if(!this.instance) return

        this.instance.setSize(this.sizes.width, this.sizes.height)
        this.instance.setPixelRatio(this.sizes.pixelRatio)
    }

    update()
    {
        if(!this.ready) return

        this.renderPipeline.render()
    }
}
