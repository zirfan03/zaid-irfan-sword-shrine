import Experience from '../Experience.js'
import Environment from './Environment.js'
import Shrine from './Shrine.js'

export default class World
{
    constructor()
    {
        this.experience = new Experience()
        this.scene = this.experience.scene
        this.resources = this.experience.resources

        this.resources.on('ready', () =>
        {
            // Setup
            this.shrine = new Shrine()
            this.environment = new Environment()
        })
    }

    update()
    {
        if(this.shrine)
            this.shrine.update()
    }
}