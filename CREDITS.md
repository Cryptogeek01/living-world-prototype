# Credits & licences

## Characters
- **Soldier.glb** (rigged humanoid with Idle / Walk / Run mocap clips): from the three.js examples (`examples/models/gltf/Soldier.glb`, three.js r170, repo MIT-licensed). The character and animations originate from Adobe Mixamo, as distributed by three.js. Visor mesh hidden; recoloured per NPC at runtime.
- Sword, shield, helmet, tunic, hood props and the sword-swing / shield-block / archery / hammering arm poses are procedural code in `js/chars.js` (this project).

## Textures & lighting (CC0, Poly Haven, https://polyhaven.com, downloaded via its public API, resized to 1k diffuse / 512 normal)
- aerial_grass_rock (terrain), dirt (paths, yard), medieval_blocks_02 (stone), clay_plaster (walls, cloth), medieval_wood (timber), bark_brown_02 (palisade), thatch_roof_angled (roofs), roof_slates_02 (hall/barracks roofs)
- HDRI: kloofendal_misty_morning_puresky (1k, environment lighting)

## Engine
- three.js r170 (MIT): `vendor/three.module.min.js` plus GLTFLoader, RGBELoader, SkeletonUtils, BufferGeometryUtils addons.

## Characters, pass 4 (CC0)
- `assets/models/goblin.glb`, `warrior.glb` and `knight.glb` come from Grab3D (https://grab3d.com): "Goblin Tinkerer", "Leather Armor Warrior" and "Armored Knight", rigged versions, licensed **CC0 1.0** with no login. Grab3D says its base meshes are AI-generated (Meshy) and then cleaned up in Blender. We cut each mesh from about 300k to about 10–12k triangles and shrank the textures to 1024 px with glTF-Transform (weld, simplify, resize, prune).

## Animation, pass 5 (CC0)
- `assets/models/anims.json`: clips from the **Quaternius Universal Animation Library (Standard)**, CC0 1.0 (https://quaternius.itch.io/universal-animation-library, free "name your own price" download with no login). We retargeted them offline onto the shared Grab3D 24-bone rig with a world-space rest-pose-aligned bake (the tool is in `../retarget/retarget.html`, outside the site). Clips used: Idle, Sword_Idle, Sword_Attack, Punch_Cross/Jab, Hit_Chest/Head, Death01, Roll, Fixing_Kneeling, Idle_Talking, PickUp_Table, Sitting, Push.
- `assets/models/villager.glb`: Grab3D "Medieval Villager" (rigged), CC0, decimated the same way as the other characters.
- Weapons, helmets and capes are procedural low-poly meshes made in code.
- `assets/models/woman.glb` (Grab3D "Witch" herbalist; we remove the hat in the shader and add a head-wrap), `noble_woman.glb` ("Desert Queen") and `king.glb` ("King"): Grab3D rigged versions, CC0, decimated to about 10–19k triangles. Children are smaller adult bodies with a larger head.
