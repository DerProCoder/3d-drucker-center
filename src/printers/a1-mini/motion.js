// Bewegung des A1 mini (Bettschubser): Kopf fährt X am Arm, Bett fährt Y (vor/zurück), Arm samt Kopf fährt Z.
// Gesteuert wird die Düsenspitze (head.userData.tip), nicht die Kopfmitte – so trifft sie die Bahn genau.
// state = { mode: 'idle' | 'printing' | 'done', x, z (relativ zur Plattenmitte), layerY, partHeight }
// Absichtlich eine eigene Kopie von bedSlingerPose (printer-a1.js): jeder Drucker hat seinen ganzen Code im eigenen Ordner.

export function createPose({ zAxis, bedAxis, head, headX, plateX, plateZ, nozzleGap }) {
  const tip = head.userData.tip.position;
  return ({ mode, x, z, layerY, partHeight }) => {
    if (mode === 'printing') {
      zAxis.position.y = layerY - nozzleGap + 0.0002; // Düse sitzt 0,2 mm über der aktuellen Schicht
      head.position.x = plateX + x - tip.x;
      bedAxis.position.z = head.position.z + tip.z - plateZ - z; // Bett fährt so, dass der Bahnpunkt unter der Düse liegt
    } else {
      zAxis.position.y = mode === 'done' ? Math.max(0, partHeight - nozzleGap + 0.02) : 0; // geparkt über dem Teil
      head.position.x = headX;
      bedAxis.position.z = 0;
    }
  };
}
