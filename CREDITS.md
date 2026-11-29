# Credits & licences

## Characters
- **Soldier.glb** (rigged humanoid with Idle / Walk / Run mocap clips): from the three.js examples (`examples/models/gltf/Soldier.glb`, three.js r170, repo MIT-licensed). The character and animations originate from Adobe Mixamo, as distributed by three.js. Visor mesh hidden; recoloured per NPC at runtime.
- Sword, shield, helmet, tunic, hood props and the sword-swing / shield-block / archery / hammering arm poses are procedural code in `js/chars.js` (this project).

## Textures & lighting (CC0, Poly Haven, https://polyhaven.com, downloaded via its public API, resized to 1k diffuse / 512 normal)
- aerial_grass_rock (terrain), dirt (paths, yard), medieval_blocks_02 (stone), clay_plaster (walls, cloth), medieval_wood (timber), bark_brown_02 (palisade), thatch_roof_angled (roofs), roof_slates_02 (hall/barracks roofs)
- HDRI: kloofendal_misty_morning_puresky (1k, environment lighting)

## Engine
- three.js r170 (MIT): `vendor/three.module.min.js` plus GLTFLoader, RGBELoader, SkeletonUtils, BufferGeometryUtils addons.
