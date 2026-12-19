import * as THREE from 'three/webgpu'
import { pass, uniform, screenUV, screenSize } from 'three/tsl'
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js'
import { Inspector } from 'three/examples/jsm/inspector/Inspector.js'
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
        this.instance.inspector = new Inspector()
        this.instance.inspector.setVisible(false)

        window.addEventListener('keydown', (event) =>
        {
            if(event.code === 'KeyK')
            {
                const inspector = this.instance.inspector
                inspector.setVisible(!inspector.getVisible())
            }
        })

        await this.instance.init()

        this.renderPipeline = new THREE.RenderPipeline(this.instance)

        const scenePass = pass(this.scene, this.camera.instance)
        this.sceneColor = scenePass.getTextureNode('output')

        this.setEffects()
        this.buildPipeline()
        
        this.ready = true
    }

    setEffects()
    {
        this.fx = {
            bloom: {
                enabled: true,
                strength: uniform(0.125),
                radius: uniform(0.375),
                threshold: uniform(0.125)
            },
            pixelate: {
                enabled: false,
                size: uniform(3)
            }
        }
        const fx = this.fx

        this.bloomPass = bloom(
            this.sceneColor,
            fx.bloom.strength,
            fx.bloom.radius,
            fx.bloom.threshold
        )

        const rebuild = () => this.buildPipeline()

        const folder = this.debug.gui.addFolder('postProcessing')
        folder.add(this.instance, 'toneMappingExposure', 0, 3, 0.01).name('exposure')

        const bloomFolder = folder.addFolder('bloom')
        bloomFolder.add(fx.bloom, 'enabled').onChange(rebuild)
        bloomFolder.add(fx.bloom.strength, 'value', 0, 3, 0.01).name('strength')
        bloomFolder.add(fx.bloom.radius, 'value', 0, 1, 0.01).name('radius')
        bloomFolder.add(fx.bloom.threshold, 'value', 0, 2, 0.01).name('threshold')

        const pixelFolder = folder.addFolder('pixelate')
        pixelFolder.add(fx.pixelate, 'enabled').onChange(rebuild)
        pixelFolder.add(fx.pixelate.size, 'value', 1, 32, 1).name('pixelSize')
    }

    buildPipeline()
    {
        const fx = this.fx
        let color = this.sceneColor

        if(fx.pixelate.enabled)
        {
            const cells = screenSize.div(fx.pixelate.size)
            const snappedUV = screenUV.mul(cells).floor().add(0.5).div(cells)
            color = this.sceneColor.sample(snappedUV)
        }

        if(fx.bloom.enabled)
            color = color.add(this.bloomPass)

        this.renderPipeline.outputNode = color
        this.renderPipeline.needsUpdate = true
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
