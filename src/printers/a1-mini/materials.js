// Materialien des A1 mini: hellgraues Gehäuse und gebürstetes Aluminium (nicht weiß), dunkelgraue Kappen,
// schwarze Druckplatte, dunkler Bettträger, messingfarbene Lüfternabe.
import * as THREE from 'three';
import { brushedAluTexture, brushedAluVerticalTexture, plateTexture } from './textures.js';

// Je Drucker eigene Materialien (wie createMaterials), die Texturen werden geteilt
export function a1MiniMaterials() {
  const plastic = (color, roughness = 0.5) => new THREE.MeshPhysicalMaterial({
    color, roughness, clearcoat: 0.25, clearcoatRoughness: 0.4,
  });
  return {
    shell: plastic(0xb3b7bc, 0.5),        // hellgrauer Kunststoff (Sockel, Kopf)
    shellShade: plastic(0x969ba1, 0.55),  // etwas dunklere Flächen (Kopfseiten, Verbindungsstück)
    cap: plastic(0x5a5e64, 0.5),          // dunkelgraue Kappen (Säule, Armende)
    hood: plastic(0x34373c, 0.5),         // Lüftungshaube unter dem Druckkopf
    dark: plastic(0x2c2e32, 0.55),        // dunkle Teile (Hotend, Bettträger)
    alu: new THREE.MeshStandardMaterial({ color: 0xc8ccd1, map: brushedAluTexture(), metalness: 0.35, roughness: 0.38 }),
    aluColumn: new THREE.MeshStandardMaterial({ color: 0xc8ccd1, map: brushedAluVerticalTexture(), metalness: 0.35, roughness: 0.38 }),
    black: new THREE.MeshStandardMaterial({ color: 0x141517, roughness: 0.7 }),
    cable: new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.45 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0e0e0f, roughness: 0.95 }),
    bed: new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.55, roughness: 0.45 }),
    plate: new THREE.MeshPhysicalMaterial({ map: plateTexture(), metalness: 0.15, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.85, roughness: 0.28 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc4c8cd, metalness: 0.85, roughness: 0.25 }),
    rod: plastic(0xd8dadd, 0.4),          // Spulenhalter-Stange
    fanBlade: new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.5 }), // Lüfterblätter
  };
}
