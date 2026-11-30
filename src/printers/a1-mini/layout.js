// Maße des Bambu Lab A1 mini in Metern (Gerät 347 × 315 × 365 mm ohne Spule, Bauraum 180³ mm).
// Ursprung mittig am Boden, Vorderseite +z, die Säule steht hinten rechts. Abgemessen an Produktfotos
// (Frontansicht: 1 px ≈ 1,47 mm), Gesamtmaße nach Datenblatt.
export const FOOT = 0.003;            // Gummifüße

// Aufdruck auf dem Schlitten („Bambu Lab A1 mini“): runde, geometrische Schrift wie das echte Bambu-Logo
export const BRAND_FONT = '"Poppins", "Segoe UI", Arial, sans-serif';

// Sockel links: flacher, abgerundeter Block unter dem Bett (Y-Achse)
export const Y_BLOCK = { x: -0.0355, w: 0.082, h: 0.064, d: 0.29 };
// Verbindungsstück zwischen beiden Sockelteilen (etwas zurückgesetzt)
export const BRIDGE = { x: 0.0278, w: 0.046, h: 0.054, d: 0.25, z: -0.03 };
// Sockel rechts: höherer Kasten mit Touchscreen vorne, trägt hinten die Säule
export const SCREEN_BOX = { x: 0.085, w: 0.072, h: 0.065, d: 0.315 };

// Säule (Z-Achse) mit dunkler Kappe
export const COLUMN = { x: 0.0895, z: -0.09, w: 0.051, d: 0.06, top: 0.365, capH: 0.023 };

// Druckbett: Platte 180 mm, Mitte über dem linken Sockel
export const PLATE = { x: -0.0355, z: 0, size: 0.18 };
export const CARRIER_Y = FOOT + Y_BLOCK.h;   // Unterkante des Bettträgers
export const BED_Y = CARRIER_Y + 0.008;       // Unterkante des Heizbetts
export const PLATE_TOP = BED_Y + 0.0085;      // Oberseite der Druckplatte

// Düse steht in Ruhe 15 cm über der Platte (Arm weit oben wie auf den Fotos)
export const NOZZLE_GAP = 0.15;

// X-Arm: von der Säule nach links, liegt vor der Säule; der Kopf rollt oben auf ihm, sein Vorderteil hängt davor
export const ARM = { left: -0.1735, right: 0.09, h: 0.024, d: 0.03, z: -0.042, belowHead: 0.019 };
// Schlitten an der Säule mit Aufdruck „A1 mini“, ragt rechts über die Säule hinaus; Drehknopf ganz rechts.
// Linke Kante so weit rechts, dass der Kopf am rechten Plattenrand nicht hineinfährt (Kopf reicht bis x = 84,2 mm, also 1,8 mm Luft).
export const CARRIAGE = { left: 0.086, right: 0.158, h: 0.053, back: -0.1, front: -0.032, belowHead: 0.0125, knobRight: 0.1735 };

// Druckkopf: Vorderteil (Mitte = Ursprung des Kopfs) steht über der Plattenmitte, die Düse sitzt mittig darunter
export const HEAD = { w: 0.054, h: 0.072, d: 0.026, z: 0 };

// Spule hängt hinten an der Säulenkappe (Achse vor/zurück)
export const SPOOL_ROD = { y: 0.35, from: -0.118, to: -0.1555 };
