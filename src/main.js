import './style.css'
import Experience from './Experience/Experience.js'

const experience = new Experience(document.querySelector('canvas.webgl'))

// import * as THREE from 'three/webgpu'
// import { color, time, positionLocal, sin, vec3 } from 'three/tsl'
// import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
// import gsap from 'gsap'
// import GUI from 'lil-gui'

// const renderer = new THREE.WebGPURenderer({ antialias: true })
// renderer.setSize(window.innerWidth, window.innerHeight)
// renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
// document.body.appendChild(renderer.domElement)
// await renderer.init()

// const scene = new THREE.Scene()
// scene.background = new THREE.Color(0x111118)

// const camera = new THREE.PerspectiveCamera(
//   60,
//   window.innerWidth / window.innerHeight,
//   0.1,
//   100
// )
// camera.position.set(0, 1, 4)

// const controls = new OrbitControls(camera, renderer.domElement)
// controls.enableDamping = true

// // TSL material: animated colour + vertex wobble
// const tint = color('#ff6644')
// const material = new THREE.MeshBasicNodeMaterial()
// material.colorNode = tint.mul(sin(time).mul(0.25).add(0.75))
// material.positionNode = positionLocal.add(
//   vec3(0, sin(positionLocal.x.mul(4).add(time.mul(2))).mul(0.05), 0)
// )

// const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 32), material)
// scene.add(mesh)

// // GSAP intro
// gsap.from(mesh.scale, { x: 0, y: 0, z: 0, duration: 1.2, ease: 'back.out(1.7)' })

// // lil-gui
// const params = { color: '#ff6644', spin: true }
// const gui = new GUI()
// gui.addColor(params, 'color').onChange((v) => tint.value.set(v))
// gui.add(params, 'spin')

// window.addEventListener('resize', () => {
//   camera.aspect = window.innerWidth / window.innerHeight
//   camera.updateProjectionMatrix()
//   renderer.setSize(window.innerWidth, window.innerHeight)
// })

// renderer.setAnimationLoop(() => {
//   if (params.spin) mesh.rotation.y += 0.005
//   controls.update()
//   renderer.render(scene, camera)
// })
