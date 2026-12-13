import * as THREE from "three";
import {
  createFeltTexture,
  createFloorTexture,
  createWoodTexture,
  getPerTotalTexture,
  getTableButtonTexture,
  TableButtonAccent,
} from "./proceduralTextures";

export const TILE_WIDTH = 0.68;
export const TILE_HEIGHT = 1.00;
export const TILE_DEPTH = 0.19;

export interface RackBuildResult {
  group: THREE.Group;
  slotLocalPositions: THREE.Vector3[];
  slotHighlightMeshes: THREE.Mesh[];
  slotColliderMeshes: THREE.Mesh[];
}

export function createTeaGlassGroup(isSoftwareGl: boolean): THREE.Group {
  const group = new THREE.Group();

  // 1. Porcelain saucer (LatheGeometry)
  const saucerPoints = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.32, 0),
    new THREE.Vector2(0.52, 0.06),
    new THREE.Vector2(0.55, 0.09),
    new THREE.Vector2(0.48, 0.1),
    new THREE.Vector2(0.28, 0.03),
    new THREE.Vector2(0, 0.03),
  ];
  const saucerGeo = new THREE.LatheGeometry(saucerPoints, 24);
  const saucerMat = new THREE.MeshStandardMaterial({
    color: 0xfaf6ee,
    roughness: 0.2,
    metalness: 0.05,
  });
  const saucer = new THREE.Mesh(saucerGeo, saucerMat);
  saucer.castShadow = true;
  saucer.receiveShadow = true;
  group.add(saucer);

  // Red/gold rim ring on saucer
  const rimGeo = new THREE.RingGeometry(0.42, 0.49, 24);
  rimGeo.rotateX(-Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.35,
    metalness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.y = 0.092;
  group.add(rim);

  // 2. Curved Turkish "İnce Belli" tea glass (LatheGeometry)
  const glassPoints: THREE.Vector2[] = [];
  const numSteps = 16;
  for (let i = 0; i <= numSteps; i++) {
    const t = i / numSteps;
    const y = 0.04 + t * 0.68;
    // Classic waist curve: wide bottom bulb, narrow middle waist, flared rim
    const r =
      0.21 -
      0.06 * Math.sin(t * Math.PI) +
      0.04 * Math.sin(t * Math.PI * 2 - 0.6) +
      t * 0.03;
    glassPoints.push(new THREE.Vector2(r, y));
  }
  const glassGeo = new THREE.LatheGeometry(glassPoints, 24);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.08,
    metalness: 0.0,
    transmission: isSoftwareGl ? 0 : 0.9,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 1.0,
    ior: 1.52,
    thickness: 0.3,
    clearcoat: 1.0,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.renderOrder = 4;
  group.add(glass);

  // 3. Brewed crimson-amber Turkish tea inside ("Tavşan Kanı")
  const teaPoints: THREE.Vector2[] = [new THREE.Vector2(0, 0.05)];
  for (let i = 0; i <= 12; i++) {
    const t = (i / 12) * 0.78;
    const y = 0.05 + t * 0.68;
    const r =
      0.19 -
      0.055 * Math.sin(t * Math.PI) +
      0.035 * Math.sin(t * Math.PI * 2 - 0.6) +
      t * 0.025;
    teaPoints.push(new THREE.Vector2(r, y));
  }
  teaPoints.push(new THREE.Vector2(0, 0.05 + 0.78 * 0.68));
  const teaGeo = new THREE.LatheGeometry(teaPoints, 20);
  const teaMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    emissive: 0x3b0a0a,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.1,
  });
  const tea = new THREE.Mesh(teaGeo, teaMat);
  group.add(tea);

  // 4. Tiny silver tea spoon resting on saucer
  const spoonGeo = new THREE.BoxGeometry(0.55, 0.02, 0.05);
  const spoonMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    metalness: 0.92,
    roughness: 0.18,
    anisotropy: 0.7,
  });
  const spoon = new THREE.Mesh(spoonGeo, spoonMat);
  spoon.position.set(0.18, 0.09, 0.26);
  spoon.rotation.y = 0.4;
  group.add(spoon);

  return group;
}

export type TableButtonId =
  | "sortSets"
  | "sortPairs"
  | "openSets"
  | "openPairs"
  | "autoProcess"
  | "undoOpen";

export interface TableActionButtonInstance {
  id: TableButtonId;
  label: string;
  accent: TableButtonAccent;
  mesh: THREE.Mesh;
  topMat: THREE.MeshStandardMaterial;
  baseZ: number;
}

export interface TableBuildResult {
  tableGroup: THREE.Group;
  discardZoneMeshes: THREE.Mesh[]; // 4 discard pads (0: bottom-right, 1: top-right, 2: top-left, 3: bottom-left)
  discardHighlightRing: THREE.Mesh;
  deckTrayMesh: THREE.Mesh;
  actionButtons: TableActionButtonInstance[];
  perScorePlaqueMat: THREE.MeshStandardMaterial;
}

export function createKahvehaneTable(
  maxAnisotropy: number,
  isSoftwareGl
  : boolean
): TableBuildResult {
  const tableGroup = new THREE.Group();

  const walnutTex = createWoodTexture("#4A2811", "#261205", maxAnisotropy);
  const mahoganyTex = createWoodTexture("#633215", "#331607", maxAnisotropy);
  const feltTex = createFeltTexture(maxAnisotropy);
  const floorTex = createFloorTexture(maxAnisotropy);

  // 1. Kahvehane floor far below table
  const floorGeo = new THREE.PlaneGeometry(70, 70);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.75,
    metalness: 0.05,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -6.2;
  floor.receiveShadow = true;
  tableGroup.add(floor);

  // Soft contact shadow under table on floor (offset >= 0.02)
  const contactCanvas = document.createElement("canvas");
  contactCanvas.width = 256;
  contactCanvas.height = 256;
  const cctx = contactCanvas.getContext("2d")!;
  const cgrad = cctx.createRadialGradient(128, 128, 20, 128, 128, 124);
  cgrad.addColorStop(0, "rgba(0,0,0,0.65)");
  cgrad.addColorStop(1, "rgba(0,0,0,0)");
  cctx.fillStyle = cgrad;
  cctx.fillRect(0, 0, 256, 256);
  const contactTex = new THREE.CanvasTexture(contactCanvas);
  const contactGeo = new THREE.PlaneGeometry(34, 27);
  contactGeo.rotateX(-Math.PI / 2);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.6,
  });
  const contactShadow = new THREE.Mesh(contactGeo, contactMat);
  contactShadow.position.y = -6.17;
  tableGroup.add(contactShadow);

  // 2. Emerald green baize playing bed (flat top surface flush at y = 0)
  const bedWidth = 25.0;
  const bedDepth = 18.6;
  const bedGeo = new THREE.BoxGeometry(bedWidth, 0.48, bedDepth);
  const bedMat = new THREE.MeshStandardMaterial({
    map: feltTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const bedMesh = new THREE.Mesh(bedGeo, bedMat);
  bedMesh.position.y = -0.24;
  bedMesh.receiveShadow = true;
  tableGroup.add(bedMesh);

  // 3. Flat Walnut Wooden Tabletop Perimeter (flush at y = 0 with the felt — no raised billiard lip)
  const rimWidth = 1.45;
  const rimHeight = 0.48;
  const railMat = new THREE.MeshStandardMaterial({
    map: walnutTex,
    roughness: 0.4,
    metalness: 0.08,
  });

  // Top & Bottom flush wooden borders (along X)
  const horizRimGeo = new THREE.BoxGeometry(
    bedWidth + rimWidth * 2,
    rimHeight,
    rimWidth
  );
  const northRim = new THREE.Mesh(horizRimGeo, railMat);
  northRim.position.set(0, -0.24, -(bedDepth / 2 + rimWidth / 2));
  northRim.castShadow = true;
  northRim.receiveShadow = true;
  tableGroup.add(northRim);

  const southRim = new THREE.Mesh(horizRimGeo, railMat);
  southRim.position.set(0, -0.24, bedDepth / 2 + rimWidth / 2);
  southRim.castShadow = true;
  southRim.receiveShadow = true;
  tableGroup.add(southRim);

  // Left & Right flush wooden borders (along Z)
  const vertRimGeo = new THREE.BoxGeometry(rimWidth, rimHeight, bedDepth);
  const westRim = new THREE.Mesh(vertRimGeo, railMat);
  westRim.position.set(-(bedWidth / 2 + rimWidth / 2), -0.24, 0);
  westRim.castShadow = true;
  westRim.receiveShadow = true;
  tableGroup.add(westRim);

  const eastRim = new THREE.Mesh(vertRimGeo, railMat);
  eastRim.position.set(bedWidth / 2 + rimWidth / 2, -0.24, 0);
  eastRim.castShadow = true;
  eastRim.receiveShadow = true;
  tableGroup.add(eastRim);

  // Lower carved mahogany apron skirt underneath tabletop for classic furniture depth
  const apronMat = new THREE.MeshStandardMaterial({
    map: mahoganyTex,
    roughness: 0.48,
    metalness: 0.06,
  });
  const apronGeo = new THREE.BoxGeometry(
    bedWidth + rimWidth * 2 - 0.5,
    0.45,
    bedDepth + rimWidth * 2 - 0.5
  );
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.position.y = -0.7;
  apronMesh.castShadow = true;
  apronMesh.receiveShadow = true;
  tableGroup.add(apronMesh);

  // 4. Flush Brushed Brass Inlay Corner Plates
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd99b26,
    metalness: 0.9,
    roughness: 0.2,
    anisotropy: 0.8,
  });
  const cornerGeo = new THREE.BoxGeometry(rimWidth, 0.02, rimWidth);
  const cornerCoords = [
    [-(bedWidth / 2 + rimWidth / 2), -(bedDepth / 2 + rimWidth / 2)],
    [bedWidth / 2 + rimWidth / 2, -(bedDepth / 2 + rimWidth / 2)],
    [-(bedWidth / 2 + rimWidth / 2), bedDepth / 2 + rimWidth / 2],
    [bedWidth / 2 + rimWidth / 2, bedDepth / 2 + rimWidth / 2],
  ];
  cornerCoords.forEach(([cx, cz]) => {
    const corner = new THREE.Mesh(cornerGeo, brassMat);
    corner.position.set(cx, 0.005, cz);
    corner.receiveShadow = true;
    tableGroup.add(corner);
  });

  // 5. Turned Wooden Table Legs (LatheGeometry)
  const legPoints = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.35, 0),
    new THREE.Vector2(0.42, 1.2),
    new THREE.Vector2(0.32, 2.8),
    new THREE.Vector2(0.48, 4.4),
    new THREE.Vector2(0.55, 5.8),
    new THREE.Vector2(0, 5.8),
  ];
  const legGeo = new THREE.LatheGeometry(legPoints, 20);
  const legMat = new THREE.MeshStandardMaterial({
    map: mahoganyTex,
    roughness: 0.52,
    metalness: 0.05,
  });
  const legPositions = [
    [-12.1, -6.2, -8.9],
    [12.1, -6.2, -8.9],
    [-12.1, -6.2, 8.9],
    [12.1, -6.2, 8.9],
  ];
  legPositions.forEach(([lx, ly, lz]) => {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(lx, ly, lz);
    leg.castShadow = true;
    tableGroup.add(leg);
  });

  // 6. Center Mahogany & Brass Deck Tray (for Indicator tile + 4x 5-tile stacks)
  const trayGeo = new THREE.BoxGeometry(4.75, 0.06, 1.56);
  const trayMat = new THREE.MeshStandardMaterial({
    map: mahoganyTex,
    roughness: 0.35,
    metalness: 0.12,
  });
  const deckTrayMesh = new THREE.Mesh(trayGeo, trayMat);
  deckTrayMesh.position.set(0, 0.03, -0.4);
  deckTrayMesh.receiveShadow = true;
  tableGroup.add(deckTrayMesh);

  const trayRimGeo = new THREE.BoxGeometry(4.88, 0.04, 1.68);
  const trayRim = new THREE.Mesh(trayRimGeo, brassMat);
  trayRim.position.set(0, 0.015, -0.4);
  tableGroup.add(trayRim);

  // 7. Four Corner Discard Coaster Pads (positioned clearly outside the ıstaka shadow & meld zones)
  const discardCoords: [number, number][] = [
    [8.25, 6.40],   // 0: Bottom-Right (Main player's discard pile)
    [8.25, -5.80],  // 1: Top-Right (Right player's discard pile)
    [-8.25, -5.80], // 2: Top-Left (Top player's discard pile)
    [-8.25, 6.40],  // 3: Bottom-Left (Left player's discard pile -> "Yerden Al")
  ];

  const discardZoneMeshes: THREE.Mesh[] = [];
  const coasterGeo = new THREE.CylinderGeometry(0.84, 0.9, 0.04, 32);
  const coasterMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.2,
  });

  discardCoords.forEach(([dx, dz], idx) => {
    const coaster = new THREE.Mesh(coasterGeo, coasterMat.clone());
    coaster.position.set(dx, 0.02, dz);
    coaster.receiveShadow = true;
    coaster.userData = { type: "discardPad", seatOffset: idx };
    tableGroup.add(coaster);
    discardZoneMeshes.push(coaster);
  });

  // Glowing highlight ring around Main Player's Discard Pad (0)
  const ringGeo = new THREE.RingGeometry(0.86, 1.04, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const discardHighlightRing = new THREE.Mesh(ringGeo, ringMat);
  discardHighlightRing.position.set(discardCoords[0][0], 0.03, discardCoords[0][1]);
  tableGroup.add(discardHighlightRing);

  // 8. Traditional Turkish Tea Glasses sitting on the flat wooden rim corners
  const tea1 = createTeaGlassGroup(isSoftwareGl);
  tea1.position.set(-11.8, 0.01, 8.1);
  tableGroup.add(tea1);

  const tea2 = createTeaGlassGroup(isSoftwareGl);
  tea2.position.set(11.8, 0.01, -8.1);
  tea2.rotation.y = Math.PI * 0.7;
  tableGroup.add(tea2);

  // 9. Inlaid Half-Height 3D Action Console anchored on south rim, tilted -0.38 rad like ıstaka tiles
  const actionConsoleGroup = new THREE.Group();
  actionConsoleGroup.position.set(0, 0.22, 9.98);
  actionConsoleGroup.rotation.x = -0.38;
  tableGroup.add(actionConsoleGroup);

  const consoleBezelGeo = new THREE.BoxGeometry(12.22, 0.46, 0.08);
  const consoleBezel = new THREE.Mesh(consoleBezelGeo, apronMat);
  consoleBezel.position.set(0, 0, -0.01);
  consoleBezel.castShadow = true;
  consoleBezel.receiveShadow = true;
  actionConsoleGroup.add(consoleBezel);

  const consoleBrassTrimGeo = new THREE.BoxGeometry(12.34, 0.52, 0.05);
  const consoleBrassTrim = new THREE.Mesh(consoleBrassTrimGeo, brassMat);
  consoleBrassTrim.position.set(0, 0, -0.032);
  actionConsoleGroup.add(consoleBrassTrim);

  const buttonDefs: {
    id: TableButtonId;
    label: string;
    accent: TableButtonAccent;
    x: number;
    width: number;
  }[] = [
    { id: "sortSets", label: "Seri Diz", accent: "wood", x: -5.12, width: 1.46 },
    { id: "sortPairs", label: "Çift Diz", accent: "wood", x: -3.54, width: 1.46 },
    { id: "openSets", label: "Seri Aç", accent: "amber", x: -1.96, width: 1.46 },
    { id: "openPairs", label: "Çift Aç", accent: "copper", x: -0.38, width: 1.46 },
    { id: "autoProcess", label: "Otomatik İşle", accent: "emerald", x: 1.45, width: 1.96 },
    { id: "undoOpen", label: "Geri Al", accent: "rose", x: 3.23, width: 1.36 },
  ];

  const buttonSideMat = new THREE.MeshStandardMaterial({
    color: 0x261409,
    roughness: 0.42,
    metalness: 0.15,
  });

  const actionButtons: TableActionButtonInstance[] = buttonDefs.map((def) => {
    const capGeo = new THREE.BoxGeometry(def.width, 0.36, 0.08);
    const topMat = new THREE.MeshStandardMaterial({
      map: getTableButtonTexture(def.label, def.accent, true, false, maxAnisotropy),
      roughness: 0.38,
      metalness: 0.06,
    });
    const materials = [
      buttonSideMat,
      buttonSideMat,
      buttonSideMat,
      buttonSideMat,
      topMat, // +Z face aimed toward player at -0.38 rad
      buttonSideMat,
    ];
    const capMesh = new THREE.Mesh(capGeo, materials);
    const baseZ = 0.055;
    capMesh.position.set(def.x, 0, baseZ);
    capMesh.castShadow = !isSoftwareGl;
    capMesh.receiveShadow = true;
    capMesh.userData = {
      type: "tableButton",
      buttonId: def.id,
      label: def.label,
    };
    actionConsoleGroup.add(capMesh);

    return {
      id: def.id,
      label: def.label,
      accent: def.accent,
      mesh: capMesh,
      topMat,
      baseZ,
    };
  });

  // Inlaid "Per Toplamı" score plaque right beside the action buttons
  const perScorePlaqueGeo = new THREE.BoxGeometry(1.92, 0.36, 0.06);
  const perScorePlaqueMat = new THREE.MeshStandardMaterial({
    map: getPerTotalTexture(0, 101, false, maxAnisotropy),
    roughness: 0.35,
    metalness: 0.08,
  });
  const perScorePlaque = new THREE.Mesh(perScorePlaqueGeo, [
    buttonSideMat,
    buttonSideMat,
    buttonSideMat,
    buttonSideMat,
    perScorePlaqueMat, // +Z face
    buttonSideMat,
  ]);
  perScorePlaque.position.set(4.99, 0, 0.045);
  perScorePlaque.receiveShadow = true;
  actionConsoleGroup.add(perScorePlaque);

  return {
    tableGroup,
    discardZoneMeshes,
    discardHighlightRing,
    deckTrayMesh,
    actionButtons,
    perScorePlaqueMat,
  };
}

export function createPlayerRackGroup(
  isMainPlayer: boolean,
  maxAnisotropy: number
): RackBuildResult {
  const group = new THREE.Group();
  const slotLocalPositions: THREE.Vector3[] = [];
  const slotHighlightMeshes: THREE.Mesh[] = [];
  const slotColliderMeshes: THREE.Mesh[] = [];

  const rackWoodTex = createWoodTexture("#733D1B", "#3B1C09", maxAnisotropy);
  const capWoodTex = createWoodTexture("#4A230D", "#220E04", maxAnisotropy);

  const woodMat = new THREE.MeshStandardMaterial({
    map: rackWoodTex,
    roughness: 0.36,
    metalness: 0.06,
  });
  const capMat = new THREE.MeshStandardMaterial({
    map: capWoodTex,
    roughness: 0.28,
    metalness: 0.1,
  });
  const velvetMat = new THREE.MeshStandardMaterial({
    color: 0x0c3d2c,
    roughness: 0.92,
    metalness: 0.0,
  });
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd99b26,
    metalness: 0.9,
    roughness: 0.2,
    anisotropy: 0.7,
  });

  if (isMainPlayer) {
    // 15 slots per row, 2 tiers (total 30 slots)
    const slotPitch = TILE_WIDTH + 0.05; // 0.73
    const rackInnerWidth = 15 * slotPitch + 0.36; // ~11.31

    // Helper: transform tier-local (ly, lz) at -0.38 rad into rack (y, z)
    const COS_A = Math.cos(-0.38); // +0.9287
    const SIN_A = Math.sin(-0.38); // -0.3709
    const toRackYZ = (yBase: number, zBase: number, ly: number, lz: number): [number, number] => [
      yBase + ly * COS_A - lz * SIN_A,
      zBase + ly * SIN_A + lz * COS_A,
    ];

    const UPPER_Y = 1.74;
    const UPPER_Z = -0.48;
    const LOWER_Y = 0.78;
    const LOWER_Z = 0.46;

    // 1. Solid Carved Two-Tier Mahogany Istaka Body (single watertight ExtrudeGeometry, zero hollow gaps)
    // Remember: rotateY(+PI/2) maps 2D (sx, sy) -> 3D (z = -sx, y = sy), so sx = -z
    const bodyPointsZY: [number, number][] = [
      [1.00, 0.00],
      [0.96, 0.22],
      toRackYZ(LOWER_Y, LOWER_Z, -0.45, 0.165).reverse() as [number, number],
      toRackYZ(LOWER_Y, LOWER_Z, -0.45, 0.115).reverse() as [number, number],
      toRackYZ(LOWER_Y, LOWER_Z, -0.525, 0.115).reverse() as [number, number],
      toRackYZ(LOWER_Y, LOWER_Z, -0.525, -0.095).reverse() as [number, number],
      toRackYZ(LOWER_Y, LOWER_Z, 0.52, -0.095).reverse() as [number, number],
      toRackYZ(UPPER_Y, UPPER_Z, -0.45, 0.165).reverse() as [number, number],
      toRackYZ(UPPER_Y, UPPER_Z, -0.45, 0.115).reverse() as [number, number],
      toRackYZ(UPPER_Y, UPPER_Z, -0.525, 0.115).reverse() as [number, number],
      toRackYZ(UPPER_Y, UPPER_Z, -0.525, -0.095).reverse() as [number, number],
      toRackYZ(UPPER_Y, UPPER_Z, 0.54, -0.095).reverse() as [number, number],
      [-0.80, 2.27],
      [-0.96, 2.24],
      [-1.00, 0.00],
    ];

    const bodyShape = new THREE.Shape();
    bodyPointsZY.forEach(([zPt, yPt], idx) => {
      if (idx === 0) bodyShape.moveTo(-zPt, yPt);
      else bodyShape.lineTo(-zPt, yPt);
    });
    bodyShape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: rackInnerWidth,
      bevelEnabled: false,
    });
    bodyGeo.rotateY(Math.PI / 2);
    bodyGeo.translate(-rackInnerWidth / 2, 0, 0);

    const bodyMesh = new THREE.Mesh(bodyGeo, woodMat);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    group.add(bodyMesh);

    // Front brass nameplate on chamfered fascia
    const plaqueGeo = new THREE.BoxGeometry(1.6, 0.08, 0.03);
    const plaque = new THREE.Mesh(plaqueGeo, brassMat);
    plaque.position.set(0, 0.12, 0.99);
    plaque.rotation.x = 0.22;
    group.add(plaque);

    // 2. Two Reclined Tier Channels (flush green baize felt, slim brass lip trim, slot dividers, colliders)
    const tierConfigs = [
      { yBase: UPPER_Y, zBase: UPPER_Z, hasCrown: true },  // row 0: upper tier
      { yBase: LOWER_Y, zBase: LOWER_Z, hasCrown: false }, // row 1: lower tier
    ];

    const channelFeltGeo = new THREE.BoxGeometry(rackInnerWidth - 0.1, 0.024, 0.206);
    const lipRodGeo = new THREE.CylinderGeometry(0.022, 0.022, rackInnerWidth - 0.04, 16);
    lipRodGeo.rotateZ(Math.PI / 2);
    const crownBrassGeo = new THREE.BoxGeometry(rackInnerWidth - 0.2, 0.03, 0.04);

    const slotHighlightGeo = new THREE.PlaneGeometry(TILE_WIDTH + 0.02, TILE_HEIGHT + 0.02);
    const slotColliderGeo = new THREE.BoxGeometry(slotPitch, TILE_HEIGHT + 0.16, 0.48);
    const hiddenColliderMat = new THREE.MeshBasicMaterial({ visible: false });
    const tickGeo = new THREE.BoxGeometry(0.02, 0.012, 0.18);
    const tickMat = new THREE.MeshStandardMaterial({
      color: 0x2d1305,
      roughness: 0.65,
    });

    tierConfigs.forEach((tier) => {
      const tierGroup = new THREE.Group();
      tierGroup.position.set(0, tier.yBase, tier.zBase);
      tierGroup.rotation.x = -0.38;
      group.add(tierGroup);

      // Green baize channel strip sits flush inside the carved wooden groove (-0.525 to -0.501)
      const channelFelt = new THREE.Mesh(channelFeltGeo, velvetMat);
      channelFelt.position.set(0, -0.513, 0.01);
      channelFelt.receiveShadow = true;
      tierGroup.add(channelFelt);

      // Slim brushed-brass inlay bead along top of front wooden retaining lip
      const lipRod = new THREE.Mesh(lipRodGeo, brassMat);
      lipRod.position.set(0, -0.448, 0.14);
      tierGroup.add(lipRod);

      if (tier.hasCrown) {
        const crownBrass = new THREE.Mesh(crownBrassGeo, brassMat);
        crownBrass.position.set(0, 0.56, -0.08);
        tierGroup.add(crownBrass);
      }

      for (let col = 0; col < 15; col++) {
        const slotIndex = (tier.hasCrown ? 0 : 15) + col;
        const x = (col - 7) * slotPitch;

        slotLocalPositions.push(new THREE.Vector3(x, tier.yBase, tier.zBase));

        if (col < 14) {
          const tick = new THREE.Mesh(tickGeo, tickMat);
          tick.position.set(x + slotPitch / 2, -0.496, 0.01);
          tierGroup.add(tick);
        }

        const hlMat = new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const hlMesh = new THREE.Mesh(slotHighlightGeo, hlMat);
        hlMesh.position.set(x, 0.0, 0.05);
        tierGroup.add(hlMesh);
        slotHighlightMeshes.push(hlMesh);

        const collider = new THREE.Mesh(slotColliderGeo, hiddenColliderMat);
        collider.position.set(x, 0.0, 0.0);
        collider.userData = { type: "rackSlot", slotIndex };
        tierGroup.add(collider);
        slotColliderMeshes.push(collider);
      }
    });

    // 3. Sculpted Mahogany End-Cheeks hugging the solid carved profile
    const cheekShape = new THREE.Shape();
    cheekShape.moveTo(-1.02, 0.0);
    cheekShape.lineTo(1.02, 0.0);
    cheekShape.lineTo(1.02, 2.28);
    cheekShape.lineTo(0.82, 2.31);
    cheekShape.lineTo(0.14, 1.38);
    cheekShape.lineTo(-0.18, 1.28);
    cheekShape.lineTo(-0.78, 0.44);
    cheekShape.lineTo(-1.02, 0.24);
    cheekShape.closePath();

    const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 3,
    });
    cheekGeo.rotateY(Math.PI / 2);

    const leftCap = new THREE.Mesh(cheekGeo, capMat);
    leftCap.position.set(-(rackInnerWidth / 2 + 0.24), 0, 0);
    leftCap.castShadow = true;
    leftCap.receiveShadow = true;
    group.add(leftCap);

    const rightCap = new THREE.Mesh(cheekGeo, capMat);
    rightCap.position.set(rackInnerWidth / 2, 0, 0);
    rightCap.castShadow = true;
    rightCap.receiveShadow = true;
    group.add(rightCap);

    // Decorative brass side pins on end-cheeks
    const pinGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16);
    pinGeo.rotateZ(Math.PI / 2);
    [
      [-(rackInnerWidth / 2 + 0.27), 0.18, 0.65],
      [-(rackInnerWidth / 2 + 0.27), 1.56, -0.58],
      [rackInnerWidth / 2 + 0.27, 0.18, 0.65],
      [rackInnerWidth / 2 + 0.27, 1.56, -0.58],
    ].forEach(([px, py, pz]) => {
      const pin = new THREE.Mesh(pinGeo, brassMat);
      pin.position.set(px, py, pz);
      group.add(pin);
    });
  } else {
    // Artisan Opponent 3D Wooden Istaka (+Z faces table center; -Z faces opponent)
    const oppWidth = 7.4;

    // Lower deck base
    const baseGeo = new THREE.BoxGeometry(oppWidth, 0.24, 1.15);
    const baseMesh = new THREE.Mesh(baseGeo, woodMat);
    baseMesh.position.set(0, 0.12, 0);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);

    // Stepped backrest wall on the +Z (table-facing) side
    const backWallGeo = new THREE.BoxGeometry(oppWidth, 0.78, 0.22);
    const backWall = new THREE.Mesh(backWallGeo, woodMat);
    backWall.position.set(0, 0.56, 0.42);
    backWall.rotation.x = 0.22;
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    group.add(backWall);

    // Decorative mahogany recessed panel & brass trim bar on the table-facing back
    const panelGeo = new THREE.BoxGeometry(oppWidth - 0.5, 0.46, 0.04);
    const panel = new THREE.Mesh(panelGeo, capMat);
    panel.position.set(0, 0.54, 0.52);
    panel.rotation.x = 0.22;
    group.add(panel);

    const brassTrimGeo = new THREE.BoxGeometry(oppWidth - 0.2, 0.045, 0.05);
    const brassTrim = new THREE.Mesh(brassTrimGeo, brassMat);
    brassTrim.position.set(0, 0.92, 0.51);
    brassTrim.rotation.x = 0.22;
    group.add(brassTrim);

    // Brass lower accent strip
    const lowerBrass = new THREE.Mesh(brassTrimGeo, brassMat);
    lowerBrass.position.set(0, 0.2, 0.56);
    group.add(lowerBrass);

    // Sculpted Mahogany End-Caps (negative sx -> +Z tall backrest, positive sx -> -Z low shelf)
    const oppCheekShape = new THREE.Shape();
    oppCheekShape.moveTo(-0.6, 0);
    oppCheekShape.lineTo(0.6, 0);
    oppCheekShape.lineTo(0.6, 0.34);
    oppCheekShape.lineTo(0.05, 0.5);
    oppCheekShape.lineTo(-0.34, 0.98);
    oppCheekShape.lineTo(-0.6, 0.96);
    oppCheekShape.closePath();

    const oppCheekGeo = new THREE.ExtrudeGeometry(oppCheekShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    oppCheekGeo.rotateY(Math.PI / 2);

    const lCap = new THREE.Mesh(oppCheekGeo, capMat);
    lCap.position.set(-(oppWidth / 2 + 0.18), 0, 0);
    lCap.castShadow = true;
    group.add(lCap);

    const rCap = new THREE.Mesh(oppCheekGeo, capMat);
    rCap.position.set(oppWidth / 2, 0, 0);
    rCap.castShadow = true;
    group.add(rCap);
  }

  return {
    group,
    slotLocalPositions,
    slotHighlightMeshes,
    slotColliderMeshes,
  };
}
