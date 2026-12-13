import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Color, GamePhase, GameState, Tile } from "../types";
import { isRealOkey } from "../logic/okeyEngine";
import {
  getPerTotalTexture,
  getTableButtonTexture,
  getTileBackTexture,
  getTileEdgeTexture,
  getTileFaceTexture,
} from "./proceduralTextures";
import {
  createKahvehaneTable,
  createPlayerRackGroup,
  RackBuildResult,
  TableButtonId,
  TILE_DEPTH,
  TILE_HEIGHT,
  TILE_WIDTH,
} from "./tableModels";

export type CameraPreset = "player" | "rack" | "top" | "wide";

interface OkeyTable3DProps {
  gameState: GameState;
  mySeatIndex: number;
  isMyTurn: boolean;
  selectedTiles: string[];
  playableIds: Set<string>;
  cameraPreset: CameraPreset;
  onTileSelectToggle: (tile: Tile) => void;
  onHandReorder: (newHand: (Tile | null)[]) => void;
  onDrawTile: () => void;
  onTakeDiscard: () => void;
  onDiscardTile: (tileId: string) => void;
  onProcessTile: (
    tile: Tile,
    targetPlayerId: string,
    setIdx: number,
    type: "set" | "pair",
    clickIdx?: number
  ) => void;
  onSortSets: () => void;
  onSortPairs: () => void;
  onOpenSets: () => void;
  onOpenPairs: () => void;
  onAutoProcess: () => void;
  onUndoOpen: () => void;
  arrangedSetScore: number;
  openThreshold: number;
}

interface TileVisualInstance {
  id: string;
  mesh: THREE.Mesh;
  faceMat: THREE.MeshStandardMaterial;
  backMat: THREE.MeshStandardMaterial;
  edgeMat: THREE.MeshStandardMaterial;
  targetPos: THREE.Vector3;
  targetEuler: THREE.Euler;
  targetScale: number;
  lastUsedFrame: number;
}

// Reusable module-scope math helpers (Zero GC in render loop)
const _targetQuat = new THREE.Quaternion();
const _tempVec3 = new THREE.Vector3();
const _rayPlaneIntersect = new THREE.Vector3();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.8);

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  player: {
    pos: [0, 10.8, 17.8],
    target: [0, 0.45, 4.2],
  },
  rack: {
    pos: [0, 8.0, 14.2],
    target: [0, 0.75, 7.6],
  },
  top: {
    pos: [0, 23.0, 4.2],
    target: [0, 0.0, 0.8],
  },
  wide: {
    pos: [-7.5, 14.6, 17.2],
    target: [0, 0.3, 1.8],
  },
};

export const OkeyTable3D: React.FC<OkeyTable3DProps> = ({
  gameState,
  mySeatIndex,
  isMyTurn,
  selectedTiles,
  playableIds,
  cameraPreset,
  onTileSelectToggle,
  onHandReorder,
  onDrawTile,
  onTakeDiscard,
  onDiscardTile,
  onProcessTile,
  onSortSets,
  onSortPairs,
  onOpenSets,
  onOpenPairs,
  onAutoProcess,
  onUndoOpen,
  arrangedSetScore,
  openThreshold,
}) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredHint, setHoveredHint] = useState<string | null>(null);

  // Store latest props in ref so WebGL event listeners & loop never go stale or tear down canvas
  const propsRef = useRef({
    gameState,
    mySeatIndex,
    isMyTurn,
    selectedTiles,
    playableIds,
    cameraPreset,
    onTileSelectToggle,
    onHandReorder,
    onDrawTile,
    onTakeDiscard,
    onDiscardTile,
    onProcessTile,
    onSortSets,
    onSortPairs,
    onOpenSets,
    onOpenPairs,
    onAutoProcess,
    onUndoOpen,
    arrangedSetScore,
    openThreshold,
  });
  propsRef.current = {
    gameState,
    mySeatIndex,
    isMyTurn,
    selectedTiles,
    playableIds,
    cameraPreset,
    onTileSelectToggle,
    onHandReorder,
    onDrawTile,
    onTakeDiscard,
    onDiscardTile,
    onProcessTile,
    onSortSets,
    onSortPairs,
    onOpenSets,
    onOpenPairs,
    onAutoProcess,
    onUndoOpen,
    arrangedSetScore,
    openThreshold,
  };

  // Sync trigger ref for rebuilding scene targets when state updates
  const syncSceneRef = useRef<(() => void) | null>(null);
  const triggerCameraPresetRef = useRef<((preset: CameraPreset) => void) | null>(
    null
  );

  useEffect(() => {
    if (syncSceneRef.current) {
      syncSceneRef.current();
    }
  }, [
    gameState,
    mySeatIndex,
    isMyTurn,
    selectedTiles,
    playableIds,
    arrangedSetScore,
    openThreshold,
  ]);

  useEffect(() => {
    if (triggerCameraPresetRef.current) {
      triggerCameraPresetRef.current(cameraPreset);
    }
  }, [cameraPreset]);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    // 1. Detect software WebGL per Three.js directive
    const isSoftwareGl = (() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) return true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: "high-performance",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    // 2. Scene, Fog & Studio Environment Reflection
    const scene = new THREE.Scene();
    const bgHex = 0x18110b;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.018);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04
    ).texture;
    pmremGenerator.dispose();

    // 3. Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 90);
    const initialPreset = CAMERA_PRESETS[propsRef.current.cameraPreset];
    camera.position.set(
      initialPreset.pos[0],
      initialPreset.pos[1],
      initialPreset.pos[2]
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(
      initialPreset.target[0],
      initialPreset.target[1],
      initialPreset.target[2]
    );
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.08;
    controls.minPolarAngle = 0.12;
    controls.minDistance = 6.5;
    controls.maxDistance = 35;
    controls.enablePan = true;
    controls.screenSpacePanning = false; // Pan smoothly along the horizontal table plane
    controls.panSpeed = 0.85;
    controls.mouseButtons = {
      LEFT: -1 as unknown as THREE.MOUSE, // Left click reserved for tile interaction & drag-drop
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    controls.update();

    let cameraTransitionActive = false;
    const desiredCamPos = new THREE.Vector3(
      initialPreset.pos[0],
      initialPreset.pos[1],
      initialPreset.pos[2]
    );
    const desiredCamTarget = new THREE.Vector3(
      initialPreset.target[0],
      initialPreset.target[1],
      initialPreset.target[2]
    );

    controls.addEventListener("start", () => {
      cameraTransitionActive = false;
    });

    triggerCameraPresetRef.current = (preset: CameraPreset) => {
      const cfg = CAMERA_PRESETS[preset];
      desiredCamPos.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      desiredCamTarget.set(cfg.target[0], cfg.target[1], cfg.target[2]);
      cameraTransitionActive = true;
    };

    // 4. Balanced 3-Point Warm Kahvehane Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xffe8c2, 0x2b1d12, 0.65);
    hemiLight.position.set(0, 25, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffdfa8, 1.45);
    keyLight.position.set(6, 18, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    const d = 16;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 35;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.35);
    fillLight.position.set(-10, 12, -8);
    scene.add(fillLight);

    // Warm Kahvehane pendant lamp glow over table center
    const pendantLight = new THREE.PointLight(0xffb74d, 1.2, 28, 1.5);
    pendantLight.position.set(0, 8.5, 1.5);
    scene.add(pendantLight);

    // 5. Build 3D Kahvehane Table & 4 Wooden Racks
    const tableBuilt = createKahvehaneTable(maxAnisotropy, isSoftwareGl);
    scene.add(tableBuilt.tableGroup);

    // Main player rack (seatOffset = 0, bottom) sits flat on felt with -0.38 rad reclined shelves
    const mainRack: RackBuildResult = createPlayerRackGroup(true, maxAnisotropy);
    mainRack.group.position.set(0, 0.01, 8.20);
    mainRack.group.rotation.x = 0;
    scene.add(mainRack.group);
    mainRack.group.updateMatrixWorld(true);

    // 3 Opponent racks (Right = 1, Top = 2, Left = 3) — +Z faces table center on all 3
    const oppRackConfigs = [
      { pos: [11.25, 0.01, 0], rotY: -Math.PI / 2 },
      { pos: [0, 0.01, -8.10], rotY: 0 },
      { pos: [-11.25, 0.01, 0], rotY: Math.PI / 2 },
    ];
    oppRackConfigs.forEach((cfg) => {
      const oppRack = createPlayerRackGroup(false, maxAnisotropy);
      oppRack.group.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      oppRack.group.rotation.y = cfg.rotY;
      scene.add(oppRack.group);
    });

    // 6. Interactive Colliders Group (Deck hitbox, Take-Discard hitbox, My-Discard hitbox, Meld hitboxes)
    const interactablesGroup = new THREE.Group();
    scene.add(interactablesGroup);

    const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });

    // Deck draw collider (covers all 4 center stacks)
    const deckCollider = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.4, 1.3),
      hiddenMat
    );
    deckCollider.position.set(0.56, 0.55, -0.4);
    deckCollider.userData = { type: "deckDraw" };
    interactablesGroup.add(deckCollider);

    // Deck visual glow ring (highlights the active stack when player needs to draw)
    const deckRingGeo = new THREE.RingGeometry(0.46, 0.58, 32);
    deckRingGeo.rotateX(-Math.PI / 2);
    const deckRingMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const deckGlowRing = new THREE.Mesh(deckRingGeo, deckRingMat);
    deckGlowRing.position.set(1.70, 0.07, -0.4);
    scene.add(deckGlowRing);

    // Left discard take collider ("Yerden Al" at Bottom-Left: [-8.25, 0.4, 6.40])
    const takeDiscardCollider = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 1.2, 1.7),
      hiddenMat
    );
    takeDiscardCollider.position.set(-8.25, 0.4, 6.40);
    takeDiscardCollider.userData = { type: "takeDiscard" };
    interactablesGroup.add(takeDiscardCollider);

    const discardRingGeo = new THREE.RingGeometry(0.62, 0.78, 32);
    discardRingGeo.rotateX(-Math.PI / 2);
    const takeDiscardRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const takeDiscardRing = new THREE.Mesh(discardRingGeo, takeDiscardRingMat);
    takeDiscardRing.position.set(-8.25, 0.05, 6.40);
    scene.add(takeDiscardRing);

    // My discard drop collider ("Taş At" at Bottom-Right: [8.25, 0.4, 6.40])
    const myDiscardCollider = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 1.2, 1.9),
      hiddenMat
    );
    myDiscardCollider.position.set(8.25, 0.4, 6.40);
    myDiscardCollider.userData = { type: "myDiscardDrop" };
    interactablesGroup.add(myDiscardCollider);

    // Dynamic Meld Colliders & Highlight Frames on the felt table
    const meldCollidersGroup = new THREE.Group();
    scene.add(meldCollidersGroup);

    // 7. Shared Tile Geometry & Tile Instance Pool
    const sharedTileGeo = new THREE.BoxGeometry(
      TILE_WIDTH,
      TILE_HEIGHT,
      TILE_DEPTH
    );
    const tilePool = new Map<string, TileVisualInstance>();
    const tilesContainer = new THREE.Group();
    scene.add(tilesContainer);

    let frameCounter = 0;

    function getOrCreateTileInstance(
      id: string,
      spawnPos?: THREE.Vector3
    ): TileVisualInstance {
      let inst = tilePool.get(id);
      if (!inst) {
        const edgeMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: getTileEdgeTexture(maxAnisotropy),
          roughness: 0.34,
          metalness: 0.03,
        });
        const faceMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.42,
          metalness: 0.02,
        });
        const backMat = new THREE.MeshStandardMaterial({
          map: getTileBackTexture(false, maxAnisotropy),
          roughness: 0.32,
          metalness: 0.03,
        });

        const materials = [
          edgeMat,
          edgeMat,
          edgeMat,
          edgeMat,
          faceMat, // +Z front
          backMat, // -Z back
        ];

        const mesh = new THREE.Mesh(sharedTileGeo, materials);
        mesh.castShadow = !isSoftwareGl;
        mesh.receiveShadow = !isSoftwareGl;
        if (spawnPos) {
          mesh.position.copy(spawnPos);
        } else {
          mesh.position.set(0.65, 1.1, -0.4);
        }
        tilesContainer.add(mesh);

        inst = {
          id,
          mesh,
          faceMat,
          backMat,
          edgeMat,
          targetPos: mesh.position.clone(),
          targetEuler: new THREE.Euler(0, 0, 0),
          targetScale: 1,
          lastUsedFrame: frameCounter,
        };
        tilePool.set(id, inst);
      } else if (!inst.mesh.visible && spawnPos) {
        inst.mesh.position.copy(spawnPos);
      }
      inst.lastUsedFrame = frameCounter;
      inst.mesh.visible = true;
      return inst;
    }

    // Interaction state inside closure
    let hoveredTileId: string | null = null;
    let hoveredSlotIndex: number | null = null;
    let hoveredMeldKey: string | null = null;
    let hoveredTableButtonId: TableButtonId | null = null;
    let pressedTableButtonId: TableButtonId | null = null;
    let pressedButtonStart: { x: number; y: number } | null = null;
    let isHoveringMyDiscard = false;

    const tableButtonMeshes = tableBuilt.actionButtons.map((b) => b.mesh);

    function isTableButtonEnabled(id: TableButtonId): boolean {
      const { gameState: gs, mySeatIndex: mySeat, isMyTurn: myTurn } =
        propsRef.current;
      const myPlayer = gs.players[mySeat];
      switch (id) {
        case "sortSets":
        case "sortPairs":
          return true;
        case "openSets":
        case "openPairs":
          return myTurn && gs.phase === GamePhase.DISCARDING;
        case "autoProcess":
          return (
            myTurn &&
            gs.phase === GamePhase.DISCARDING &&
            Boolean(myPlayer?.hasOpened)
          );
        case "undoOpen":
          return myTurn && Boolean(myPlayer?.canUndoOpen);
      }
    }

    let draggingTile: {
      tile: Tile;
      fromSlotIndex: number;
      startX: number;
      startY: number;
      hasMoved: boolean;
      currentWorldPos: THREE.Vector3;
    } | null = null;

    let lastClickTime = 0;
    let lastClickedTileId: string | null = null;

    // Precompute world positions for the 30 rack slots
    const rackSlotWorldPositions: THREE.Vector3[] = mainRack.slotLocalPositions.map(
      (localPos) => {
        const wp = localPos.clone();
        mainRack.group.localToWorld(wp);
        return wp;
      }
    );

    // 8. Sync 3D Scene from React GameState
    function syncSceneTargets() {
      frameCounter++;
      const {
        gameState: gs,
        mySeatIndex: mySeat,
        isMyTurn: myTurn,
        selectedTiles: selIds,
        playableIds: playIds,
        arrangedSetScore: perScore,
        openThreshold: perThreshold,
      } = propsRef.current;

      const okeyTile = gs.okeyTile;
      const myPlayer = gs.players[mySeat];

      // Update Deck & Discard visual action rings
      const canDraw = myTurn && gs.phase === GamePhase.PLAYING;
      const canDiscard = myTurn && gs.phase === GamePhase.DISCARDING;

      const leftSeatIdx = (mySeat + 3) % 4;
      const hasLeftDiscard = Boolean(
        gs.players[leftSeatIdx]?.lastDiscardedTile
      );

      deckRingMat.opacity = canDraw && gs.deck.length > 0 ? 0.75 : 0.0;
      takeDiscardRingMat.opacity =
        canDraw && gs.discardPile.length > 0 && hasLeftDiscard ? 0.75 : 0.0;

      const myDiscardRingMat = tableBuilt.discardHighlightRing
        .material as THREE.MeshBasicMaterial;
      myDiscardRingMat.opacity =
        canDiscard && (isHoveringMyDiscard || selIds.length === 1 || draggingTile?.hasMoved)
          ? 0.8
          : canDiscard
          ? 0.35
          : 0.0;

      // Update slot highlights on main rack
      mainRack.slotHighlightMeshes.forEach((hlMesh, idx) => {
        const mat = hlMesh.material as THREE.MeshBasicMaterial;
        if (draggingTile?.hasMoved && hoveredSlotIndex === idx) {
          mat.opacity = 0.55;
        } else {
          mat.opacity = 0.0;
        }
      });

      // Update 3D Table Inlaid Action Buttons (textures & tactile push along local Z)
      tableBuilt.actionButtons.forEach((btn) => {
        const enabled = isTableButtonEnabled(btn.id);
        const hovered = hoveredTableButtonId === btn.id;
        const pressed = pressedTableButtonId === btn.id;
        const tex = getTableButtonTexture(
          btn.label,
          btn.accent,
          enabled,
          hovered,
          maxAnisotropy
        );
        if (btn.topMat.map !== tex) {
          btn.topMat.map = tex;
          btn.topMat.needsUpdate = true;
        }
        btn.mesh.position.z =
          btn.baseZ + (pressed && enabled ? -0.022 : hovered && enabled ? 0.012 : 0);
      });

      const perTex = getPerTotalTexture(
        perScore,
        perThreshold,
        Boolean(myPlayer?.hasOpened),
        maxAnisotropy
      );
      if (tableBuilt.perScorePlaqueMat.map !== perTex) {
        tableBuilt.perScorePlaqueMat.map = perTex;
        tableBuilt.perScorePlaqueMat.needsUpdate = true;
      }

      // A) Player's 30 Rack Tiles
      const totalDeckCount = gs.deck.length;
      const deckPerStack = totalDeckCount > 20 ? Math.ceil(totalDeckCount / 4) : 5;
      const activeStackIdx =
        totalDeckCount > 0
          ? Math.min(3, Math.floor((totalDeckCount - 1) / deckPerStack))
          : 0;
      const activeStackX = -0.58 + activeStackIdx * 0.76;
      deckGlowRing.position.set(activeStackX, 0.07, -0.4);

      const deckSpawnPos = new THREE.Vector3(activeStackX, 0.95, -0.4);
      if (myPlayer) {
        myPlayer.hand.forEach((tile, slotIdx) => {
          if (!tile || slotIdx >= 30) return;
          const inst = getOrCreateTileInstance(tile.id, deckSpawnPos);

          const isOkey = isRealOkey(tile, okeyTile);
          const isPlayable = playIds.has(tile.id);
          const isSelected = selIds.includes(tile.id);
          const isNewlyDrawn = myPlayer.lastDrawnTileId === tile.id;
          const isHovered = hoveredTileId === tile.id && !draggingTile?.hasMoved;

          const faceTex = getTileFaceTexture(
            tile.color,
            tile.number,
            isOkey,
            isPlayable,
            isSelected,
            isNewlyDrawn,
            maxAnisotropy
          );
          if (inst.faceMat.map !== faceTex) {
            inst.faceMat.map = faceTex;
            inst.faceMat.needsUpdate = true;
          }

          inst.edgeMat.color.setHex(
            isSelected
              ? 0xfbbf24
              : isNewlyDrawn
              ? 0x38bdf8
              : 0xffffff
          );

          const baseSlotWorld = rackSlotWorldPositions[slotIdx];
          const liftY = isSelected ? 0.25 : isHovered ? 0.12 : 0;
          const liftZ = isSelected ? 0.12 : isHovered ? 0.06 : 0;

          inst.targetPos.set(
            baseSlotWorld.x,
            baseSlotWorld.y + liftY,
            baseSlotWorld.z + liftZ
          );
          // Match reclined rack shelf angle (-0.38 rad toward camera)
          inst.targetEuler.set(-0.38, 0, 0);
          inst.targetScale = isSelected ? 1.05 : 1.0;

          inst.mesh.userData = {
            type: "handTile",
            tile,
            slotIndex: slotIdx,
          };
        });
      }

      // B) Opponent Racks (visual face-down tiles behind stepped wooden backrest)
      for (let offset = 1; offset <= 3; offset++) {
        const seatIdx = (mySeat + offset) % 4;
        const opp = gs.players[seatIdx];
        if (!opp) continue;
        const count = opp.hand.filter((t) => t !== null).length;
        const cfg = oppRackConfigs[offset - 1];

        for (let i = 0; i < Math.min(count, 22); i++) {
          const id = `opp_tile_${offset}_${i}`;
          const inst = getOrCreateTileInstance(id);
          const row = i < 11 ? 0 : 1;
          const col = i % 11;
          const localX = (col - 5) * 0.62;
          const localY = row === 0 ? 0.92 : 0.62;
          const localZ = row === 0 ? 0.04 : -0.28;

          _tempVec3.set(localX, localY, localZ);
          _tempVec3.applyAxisAngle(new THREE.Vector3(0, 1, 0), cfg.rotY);

          inst.targetPos.set(
            cfg.pos[0] + _tempVec3.x,
            cfg.pos[1] + _tempVec3.y,
            cfg.pos[2] + _tempVec3.z
          );
          inst.targetEuler.set(0, cfg.rotY + Math.PI, 0);
          inst.targetScale = 0.86;
          inst.mesh.userData = { type: "opponentTile" };
        }
      }

      // C) Indicator Tile & Real 1:1 Countable Center Deck Stacks (5-tile stacks)
      if (gs.indicator) {
        const indInst = getOrCreateTileInstance(`indicator_${gs.indicator.id}`);
        const faceTex = getTileFaceTexture(
          gs.indicator.color,
          gs.indicator.number,
          false,
          false,
          false,
          false,
          maxAnisotropy
        );
        if (indInst.faceMat.map !== faceTex) {
          indInst.faceMat.map = faceTex;
          indInst.faceMat.needsUpdate = true;
        }
        indInst.edgeMat.color.setHex(0xffffff);
        indInst.targetPos.set(-1.68, 0.15, -0.4);
        indInst.targetEuler.set(-Math.PI / 2, 0, 0);
        indInst.targetScale = 0.90;
        indInst.mesh.userData = { type: "indicatorTile" };
      }

      const deckStepY = TILE_DEPTH * 0.90 + 0.006;
      for (let i = 0; i < totalDeckCount; i++) {
        const stackIdx = Math.min(3, Math.floor(i / deckPerStack));
        const inStack = i - stackIdx * deckPerStack;
        const sx = -0.58 + stackIdx * 0.76;
        const sy = 0.15 + inStack * deckStepY;

        const dInst = getOrCreateTileInstance(`deck_visual_${i}`);
        dInst.edgeMat.color.setHex(0xffffff);
        dInst.targetPos.set(sx, sy, -0.4);
        dInst.targetEuler.set(Math.PI / 2, 0, 0);
        dInst.targetScale = 0.90;
        dInst.mesh.userData = { type: "deckDraw" };
      }

      // D) 4 Corner Discard Tiles (strictly per-seat lastDiscardedTile & unified tile.id for smooth flight)
      const discardPadCoords: [number, number][] = [
        [8.25, 6.40],   // 0: My discard (Bottom-Right)
        [8.25, -5.80],  // 1: Right player discard (Top-Right)
        [-8.25, -5.80], // 2: Top player discard (Top-Left)
        [-8.25, 6.40],  // 3: Left player discard / Take Discard (Bottom-Left)
      ];

      for (let offset = 0; offset < 4; offset++) {
        const seatIdx = (mySeat + offset) % 4;
        const p = gs.players[seatIdx];
        const dTile = p?.lastDiscardedTile;

        if (dTile) {
          const spawnFrom =
            offset === 0
              ? new THREE.Vector3(0, 1.1, 8.20)
              : new THREE.Vector3(
                  oppRackConfigs[offset - 1].pos[0],
                  0.9,
                  oppRackConfigs[offset - 1].pos[2]
                );
          const dInst = getOrCreateTileInstance(dTile.id, spawnFrom);
          const isOkey = isRealOkey(dTile, okeyTile);
          const faceTex = getTileFaceTexture(
            dTile.color,
            dTile.number,
            isOkey,
            false,
            false,
            false,
            maxAnisotropy
          );
          if (dInst.faceMat.map !== faceTex) {
            dInst.faceMat.map = faceTex;
            dInst.faceMat.needsUpdate = true;
          }
          dInst.edgeMat.color.setHex(isOkey ? 0xfbbf24 : 0xffffff);
          const [dx, dz] = discardPadCoords[offset];
          dInst.targetPos.set(dx, 0.16, dz);
          dInst.targetEuler.set(-Math.PI / 2, 0, 0);
          dInst.targetScale = 1.12;
          dInst.mesh.userData =
            offset === 3
              ? { type: "takeDiscard" }
              : offset === 0
              ? { type: "myDiscardDrop" }
              : { type: "otherDiscard" };
        }
      }

      // E) Opened Sets (Left Half: PERLER) & Opened Pairs (Right Half: ÇİFTLER) — strictly separated
      while (meldCollidersGroup.children.length > 0) {
        const child = meldCollidersGroup.children[0] as THREE.Mesh;
        meldCollidersGroup.remove(child);
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }

      interface MeldItem {
        playerId: string;
        idx: number;
        meldType: "set" | "pair";
        tiles: Tile[];
      }
      const allSets: MeldItem[] = [];
      const allPairs: MeldItem[] = [];
      gs.players.forEach((p) => {
        p.openedSets.forEach((s, idx) => {
          allSets.push({ playerId: p.id, idx, meldType: "set", tiles: s.tiles });
        });
        p.openedPairs.forEach((pair, idx) => {
          allPairs.push({ playerId: p.id, idx, meldType: "pair", tiles: pair });
        });
      });

      interface LaneTemplate {
        z: number;
        xMin: number;
        xMax: number;
      }

      // Left half exclusively for Perler (Sets & Runs)
      const perLanes: LaneTemplate[] = [
        { z: -4.95, xMin: -6.85, xMax: -0.55 },
        { z: -3.75, xMin: -9.65, xMax: -0.55 },
        { z: -2.55, xMin: -9.65, xMax: -0.55 },
        { z: -1.35, xMin: -9.65, xMax: -2.75 },
        { z: -0.15, xMin: -9.65, xMax: -2.75 },
        { z: 1.35, xMin: -9.65, xMax: -0.55 },
        { z: 2.55, xMin: -9.65, xMax: -0.55 },
        { z: 3.75, xMin: -9.65, xMax: -0.55 },
        { z: 4.95, xMin: -6.85, xMax: -0.55 },
        { z: -6.15, xMin: -6.85, xMax: -0.55 },
        { z: 6.10, xMin: -6.85, xMax: -0.55 },
      ];

      // Right half exclusively for Çiftler (Pairs)
      const pairLanes: LaneTemplate[] = [
        { z: -4.95, xMin: 0.55, xMax: 6.85 },
        { z: -3.75, xMin: 0.55, xMax: 9.65 },
        { z: -2.55, xMin: 0.55, xMax: 9.65 },
        { z: -1.35, xMin: 2.75, xMax: 9.65 },
        { z: -0.15, xMin: 2.75, xMax: 9.65 },
        { z: 1.35, xMin: 0.55, xMax: 9.65 },
        { z: 2.55, xMin: 0.55, xMax: 9.65 },
        { z: 3.75, xMin: 0.55, xMax: 9.65 },
        { z: 4.95, xMin: 0.55, xMax: 6.85 },
        { z: -6.15, xMin: 0.55, xMax: 6.85 },
        { z: 6.10, xMin: 0.55, xMax: 6.85 },
      ];

      interface PlacedMeld {
        item: MeldItem;
        laneIdx: number;
        xCenter: number;
        zPos: number;
        effectiveScale: number;
        effectiveStepX: number;
        padWidth: number;
      }

      const tryPackGroup = (
        items: MeldItem[],
        lanes: LaneTemplate[],
        baseScale: number
      ): PlacedMeld[] | null => {
        const laneCursors = lanes.map((l) => l.xMin);
        const placed: PlacedMeld[] = [];
        const baseStepX = TILE_WIDTH * baseScale + 0.03;
        const meldGap = 0.28;

        for (const item of items) {
          const rawTilesW = item.tiles.length * baseStepX;
          let chosenLane = -1;
          let effScale = baseScale;
          let effStepX = baseStepX;
          let padW = rawTilesW + 0.24;

          for (let li = 0; li < lanes.length; li++) {
            const lane = lanes[li];
            const avail = lane.xMax - laneCursors[li];
            const maxLaneW = lane.xMax - lane.xMin;

            if (padW <= avail) {
              chosenLane = li;
              break;
            }
            if (laneCursors[li] === lane.xMin && padW > maxLaneW) {
              const fitRatio = (maxLaneW - 0.26) / rawTilesW;
              effScale = baseScale * fitRatio;
              effStepX = baseStepX * fitRatio;
              padW = item.tiles.length * effStepX + 0.24;
              chosenLane = li;
              break;
            }
          }

          if (chosenLane === -1) {
            return null;
          }

          const xCenter = laneCursors[chosenLane] + padW / 2;
          laneCursors[chosenLane] += padW + meldGap;
          placed.push({
            item,
            laneIdx: chosenLane,
            xCenter,
            zPos: lanes[chosenLane].z,
            effectiveScale: effScale,
            effectiveStepX: effStepX,
            padWidth: padW,
          });
        }

        // Center each lane neatly within its own zone bounds
        for (let li = 0; li < lanes.length; li++) {
          const inLane = placed.filter((p) => p.laneIdx === li);
          if (inLane.length === 0) continue;
          const minEdge = inLane[0].xCenter - inLane[0].padWidth / 2;
          const maxEdge =
            inLane[inLane.length - 1].xCenter +
            inLane[inLane.length - 1].padWidth / 2;
          const contentCenter = (minEdge + maxEdge) / 2;
          const zoneCenter = (lanes[li].xMin + lanes[li].xMax) / 2;
          const shift = zoneCenter - contentCenter;
          inLane.forEach((p) => {
            p.xCenter += shift;
          });
        }

        return placed;
      };

      const packedSets =
        tryPackGroup(allSets, perLanes, 0.86) ||
        tryPackGroup(allSets, perLanes, 0.72) ||
        tryPackGroup(allSets, perLanes, 0.58) ||
        [];

      const packedPairs =
        tryPackGroup(allPairs, pairLanes, 0.86) ||
        tryPackGroup(allPairs, pairLanes, 0.72) ||
        tryPackGroup(allPairs, pairLanes, 0.58) ||
        [];

      [...packedSets, ...packedPairs].forEach((pm) => {
        const { item, xCenter, zPos, effectiveScale, effectiveStepX } = pm;
        const totalWidth = item.tiles.length * effectiveStepX;
        const startX = xCenter - totalWidth / 2 + effectiveStepX / 2;

        item.tiles.forEach((t, tIdx) => {
          const inst = getOrCreateTileInstance(t.id);
          const isOkey = isRealOkey(t, okeyTile);
          const faceTex = getTileFaceTexture(
            t.color,
            t.number,
            isOkey,
            false,
            false,
            false,
            maxAnisotropy
          );
          if (inst.faceMat.map !== faceTex) {
            inst.faceMat.map = faceTex;
            inst.faceMat.needsUpdate = true;
          }
          inst.edgeMat.color.setHex(isOkey ? 0xfbbf24 : 0xffffff);

          const tx = startX + tIdx * effectiveStepX;
          inst.targetPos.set(tx, 0.13, zPos);
          inst.targetEuler.set(-Math.PI / 2, 0, 0);
          inst.targetScale = effectiveScale;
          inst.mesh.userData = {
            type: "meldTarget",
            playerId: item.playerId,
            setIdx: item.idx,
            meldType: item.meldType,
            tileIdx: tIdx,
            tileCount: item.tiles.length,
          };
        });

        const meldKey = `${item.meldType}_${item.playerId}_${item.idx}`;
        const padGeo = new THREE.BoxGeometry(
          totalWidth + 0.24,
          0.04,
          TILE_HEIGHT * effectiveScale + 0.18
        );
        const isHoveredMeld = hoveredMeldKey === meldKey;
        const padMat = new THREE.MeshBasicMaterial({
          color: isHoveredMeld
            ? item.meldType === "pair"
              ? 0x38bdf8
              : 0x10b981
            : 0x07261a,
          transparent: true,
          opacity: isHoveredMeld ? 0.55 : 0.65,
          depthWrite: false,
        });
        const padMesh = new THREE.Mesh(padGeo, padMat);
        padMesh.position.set(xCenter, 0.02, zPos);
        padMesh.userData = {
          type: "meldTarget",
          meldKey,
          playerId: item.playerId,
          setIdx: item.idx,
          meldType: item.meldType,
          tileCount: item.tiles.length,
          startX,
          meldStepX: effectiveStepX,
        };
        meldCollidersGroup.add(padMesh);
      });

      // Hide any unused pooled tile instances
      tilePool.forEach((inst) => {
        if (inst.lastUsedFrame !== frameCounter) {
          inst.mesh.visible = false;
        }
      });
    }

    syncSceneRef.current = syncSceneTargets;
    syncSceneTargets();

    // 9. Raycasting & Pointer Interaction (Click, Double-Click, Drag-and-Drop on 3D Rack & Table)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    function updatePointer(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    function onPointerDown(e: PointerEvent) {
      if (e.button !== 0) return; // Only left click or touch
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);

      // Check player's hand tiles first
      const visibleTileMeshes: THREE.Mesh[] = [];
      tilePool.forEach((inst) => {
        if (inst.mesh.visible) visibleTileMeshes.push(inst.mesh);
      });

      const tileHits = raycaster.intersectObjects(visibleTileMeshes, false);
      if (tileHits.length > 0) {
        const hitObj = tileHits[0].object;
        const ud = hitObj.userData;

        if (ud?.type === "handTile" && ud.tile) {
          const inst = tilePool.get(ud.tile.id);
          draggingTile = {
            tile: ud.tile,
            fromSlotIndex: ud.slotIndex,
            startX: e.clientX,
            startY: e.clientY,
            hasMoved: false,
            currentWorldPos: inst
              ? inst.mesh.position.clone()
              : new THREE.Vector3(),
          };
          renderer.domElement.style.cursor = "grabbing";
          return;
        }
      }

      // Check 3D Inlaid Table Action Buttons
      const btnHits = raycaster.intersectObjects(tableButtonMeshes, false);
      if (btnHits.length > 0) {
        const ud = btnHits[0].object.userData;
        if (ud?.type === "tableButton" && ud.buttonId) {
          pressedTableButtonId = ud.buttonId as TableButtonId;
          pressedButtonStart = { x: e.clientX, y: e.clientY };
          syncSceneTargets();
          return;
        }
      }
    }

    let lastHoverTime = 0;
    function onPointerMove(e: PointerEvent) {
      updatePointer(e);

      // Handle active 3D tile dragging
      if (draggingTile) {
        const dist = Math.hypot(
          e.clientX - draggingTile.startX,
          e.clientY - draggingTile.startY
        );
        if (dist > 6) {
          draggingTile.hasMoved = true;
        }

        if (draggingTile.hasMoved) {
          raycaster.setFromCamera(pointer, camera);
          if (raycaster.ray.intersectPlane(_dragPlane, _rayPlaneIntersect)) {
            draggingTile.currentWorldPos.copy(_rayPlaneIntersect);
          }

          // Check what target we are hovering while dragging (Rack slot, Meld on table, or My Discard zone)
          const slotHits = raycaster.intersectObjects(
            mainRack.slotColliderMeshes,
            false
          );
          hoveredSlotIndex =
            slotHits.length > 0 ? slotHits[0].object.userData.slotIndex : null;

          const meldHits = raycaster.intersectObjects(
            meldCollidersGroup.children,
            false
          );
          hoveredMeldKey =
            meldHits.length > 0 ? meldHits[0].object.userData.meldKey : null;

          const discardHits = raycaster.intersectObject(
            myDiscardCollider,
            false
          );
          isHoveringMyDiscard = discardHits.length > 0;

          if (isHoveringMyDiscard) {
            setHoveredHint("Taşı Yere Atmak İçin Bırakın");
          } else if (hoveredMeldKey) {
            setHoveredHint("Pere Taş İşlemek / Okey Almak İçin Bırakın");
          } else if (hoveredSlotIndex !== null) {
            setHoveredHint(`Istaka Yuvası #${hoveredSlotIndex + 1}`);
          } else {
            setHoveredHint(null);
          }

          syncSceneTargets();
          return;
        }
      }

      // Throttle hover raycast to 25fps
      const now = performance.now();
      if (now - lastHoverTime < 40) return;
      lastHoverTime = now;

      raycaster.setFromCamera(pointer, camera);
      const candidates: THREE.Object3D[] = [
        deckCollider,
        takeDiscardCollider,
        myDiscardCollider,
        ...tableButtonMeshes,
        ...meldCollidersGroup.children,
      ];
      tilePool.forEach((inst) => {
        if (inst.mesh.visible && inst.mesh.userData?.type === "handTile") {
          candidates.push(inst.mesh);
        }
      });

      const hits = raycaster.intersectObjects(candidates, false);
      let nextHoveredTile: string | null = null;
      let nextHoveredMeld: string | null = null;
      let nextHoveredBtn: TableButtonId | null = null;
      let nextHoverDiscard = false;
      let hint: string | null = null;

      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        if (ud?.type === "handTile" && ud.tile) {
          nextHoveredTile = ud.tile.id;
          renderer.domElement.style.cursor = "grab";
          hint = `${ud.tile.color === Color.JOKER ? "Sahte Okey" : ud.tile.number} (Seçmek için tıkla, taşımak için sürükle)`;
        } else if (ud?.type === "tableButton" && ud.buttonId) {
          const btnId = ud.buttonId as TableButtonId;
          nextHoveredBtn = btnId;
          const enabled = isTableButtonEnabled(btnId);
          renderer.domElement.style.cursor = enabled ? "pointer" : "not-allowed";
          hint = enabled ? `${ud.label}` : `${ud.label} (Şu an kullanılamaz)`;
        } else if (ud?.type === "deckDraw") {
          renderer.domElement.style.cursor = "pointer";
          hint = `Desteden Taş Çek (${propsRef.current.gameState.deck.length} Kaldı)`;
        } else if (ud?.type === "takeDiscard") {
          renderer.domElement.style.cursor = "pointer";
          hint = "Yan Oyuncunun Attığı Taşı Al (Yerden Al)";
        } else if (ud?.type === "myDiscardDrop") {
          nextHoverDiscard = true;
          renderer.domElement.style.cursor = "pointer";
          hint = "Seçili Taşı Yere At";
        } else if (ud?.type === "meldTarget") {
          nextHoveredMeld = ud.meldKey || null;
          renderer.domElement.style.cursor = "pointer";
          hint = "Seçili Taşı Bu Pere İşle / Okey Değiştir";
        } else {
          renderer.domElement.style.cursor = "default";
        }
      } else {
        renderer.domElement.style.cursor = "default";
      }

      setHoveredHint(hint);

      if (
        nextHoveredTile !== hoveredTileId ||
        nextHoveredMeld !== hoveredMeldKey ||
        nextHoveredBtn !== hoveredTableButtonId ||
        nextHoverDiscard !== isHoveringMyDiscard
      ) {
        hoveredTileId = nextHoveredTile;
        hoveredMeldKey = nextHoveredMeld;
        hoveredTableButtonId = nextHoveredBtn;
        isHoveringMyDiscard = nextHoverDiscard;
        syncSceneTargets();
      }
    }

    function onPointerUp(e: PointerEvent) {
      if (e.button !== 0) return;
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);

      const {
        gameState: gs,
        mySeatIndex: mySeat,
        selectedTiles: selIds,
        onTileSelectToggle: selectToggle,
        onHandReorder: reorder,
        onDrawTile: drawTile,
        onTakeDiscard: takeDiscard,
        onDiscardTile: discardTile,
        onProcessTile: processTile,
        onSortSets: sortSets,
        onSortPairs: sortPairs,
        onOpenSets: openSets,
        onOpenPairs: openPairs,
        onAutoProcess: autoProcess,
        onUndoOpen: undoOpen,
      } = propsRef.current;

      if (pressedTableButtonId) {
        const downBtnId = pressedTableButtonId;
        const startPt = pressedButtonStart;
        pressedTableButtonId = null;
        pressedButtonStart = null;
        syncSceneTargets();

        const moved = startPt
          ? Math.hypot(e.clientX - startPt.x, e.clientY - startPt.y)
          : 0;
        if (moved < 8) {
          const btnHits = raycaster.intersectObjects(tableButtonMeshes, false);
          if (
            btnHits.length > 0 &&
            btnHits[0].object.userData?.buttonId === downBtnId
          ) {
            if (downBtnId === "sortSets") sortSets();
            else if (downBtnId === "sortPairs") sortPairs();
            else if (downBtnId === "openSets") openSets();
            else if (downBtnId === "openPairs") openPairs();
            else if (downBtnId === "autoProcess") autoProcess();
            else if (downBtnId === "undoOpen") undoOpen();
            return;
          }
        }
      }

      if (draggingTile) {
        const dragged = draggingTile;
        draggingTile = null;
        hoveredSlotIndex = null;
        hoveredMeldKey = null;
        isHoveringMyDiscard = false;
        setHoveredHint(null);
        renderer.domElement.style.cursor = "default";

        if (dragged.hasMoved) {
          // 1) Check if dropped on My Discard Zone
          const discardHits = raycaster.intersectObject(
            myDiscardCollider,
            false
          );
          if (discardHits.length > 0) {
            discardTile(dragged.tile.id);
            syncSceneTargets();
            return;
          }

          // 2) Check if dropped on an Opened Meld on the table
          const meldHits = raycaster.intersectObjects(
            meldCollidersGroup.children,
            false
          );
          if (meldHits.length > 0) {
            const mud = meldHits[0].object.userData;
            const hitX = meldHits[0].point.x;
            const approxIdx = Math.round(
              (hitX - (mud.startX || 0)) / (mud.meldStepX || 0.5)
            );
            processTile(
              dragged.tile,
              mud.playerId,
              mud.setIdx,
              mud.meldType,
              approxIdx
            );
            syncSceneTargets();
            return;
          }

          // 3) Check if dropped on a 3D Rack Slot (0..29)
          const slotHits = raycaster.intersectObjects(
            mainRack.slotColliderMeshes,
            false
          );
          let targetSlot =
            slotHits.length > 0 ? slotHits[0].object.userData.slotIndex : null;

          // If dropped slightly outside a collider but near the rack, find nearest slot
          if (targetSlot === null && dragged.currentWorldPos.z > 5.4) {
            let bestDist = Infinity;
            rackSlotWorldPositions.forEach((wp, idx) => {
              const d = wp.distanceToSquared(dragged.currentWorldPos);
              if (d < bestDist) {
                bestDist = d;
                targetSlot = idx;
              }
            });
          }

          if (targetSlot !== null && targetSlot !== dragged.fromSlotIndex) {
            const myPlayer = gs.players[mySeat];
            if (myPlayer) {
              const nextHand = [...myPlayer.hand];
              const temp = nextHand[targetSlot];
              nextHand[targetSlot] = dragged.tile;
              nextHand[dragged.fromSlotIndex] = temp;
              reorder(nextHand);
              return;
            }
          }

          syncSceneTargets();
          return;
        }

        // Short click on a hand tile: check double-click to discard, or toggle selection
        const now = performance.now();
        if (
          lastClickedTileId === dragged.tile.id &&
          now - lastClickTime < 320 &&
          gs.phase === GamePhase.DISCARDING
        ) {
          lastClickedTileId = null;
          discardTile(dragged.tile.id);
          return;
        }
        lastClickTime = now;
        lastClickedTileId = dragged.tile.id;
        selectToggle(dragged.tile);
        return;
      }

      // Click on non-hand objects (Deck, Take Discard, My Discard, or Opened Melds)
      const candidates: THREE.Object3D[] = [
        deckCollider,
        takeDiscardCollider,
        myDiscardCollider,
        ...meldCollidersGroup.children,
      ];
      const hits = raycaster.intersectObjects(candidates, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData;
        if (ud?.type === "deckDraw") {
          drawTile();
        } else if (ud?.type === "takeDiscard") {
          takeDiscard();
        } else if (ud?.type === "myDiscardDrop" && selIds.length === 1) {
          discardTile(selIds[0]);
        } else if (ud?.type === "meldTarget" && selIds.length === 1) {
          const myPlayer = gs.players[mySeat];
          const tile = myPlayer?.hand.find((t) => t?.id === selIds[0]);
          if (tile) {
            const hitX = hits[0].point.x;
            const approxIdx = Math.round(
              (hitX - (ud.startX || 0)) / (ud.meldStepX || 0.5)
            );
            processTile(
              tile,
              ud.playerId,
              ud.setIdx,
              ud.meldType,
              approxIdx
            );
          }
        }
      }
    }

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    // Resize listener (both window resize and container ResizeObserver for sidebar collapse/expand)
    function onResize() {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener("resize", onResize);
    const resizeObserver = new ResizeObserver(() => {
      onResize();
    });
    resizeObserver.observe(container);

    // Pre-warm shaders on hardware GPUs
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // 10. Animation Loop with Software-WebGL Pacing & Exponential Damping
    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);

      // Smoothly damp camera when switching presets
      if (cameraTransitionActive) {
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          desiredCamPos.x,
          6.5,
          dt
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          desiredCamPos.y,
          6.5,
          dt
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          desiredCamPos.z,
          6.5,
          dt
        );

        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          desiredCamTarget.x,
          6.5,
          dt
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          desiredCamTarget.y,
          6.5,
          dt
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          desiredCamTarget.z,
          6.5,
          dt
        );

        if (
          camera.position.distanceToSquared(desiredCamPos) < 0.002 &&
          controls.target.distanceToSquared(desiredCamTarget) < 0.002
        ) {
          cameraTransitionActive = false;
        }
      }

      controls.update();

      // Smoothly damp all active 3D tiles
      const alpha = 1 - Math.exp(-14 * dt);
      tilePool.forEach((inst) => {
        if (!inst.mesh.visible) return;

        if (
          draggingTile &&
          draggingTile.hasMoved &&
          draggingTile.tile.id === inst.id
        ) {
          inst.mesh.position.lerp(draggingTile.currentWorldPos, 0.45);
          _targetQuat.setFromEuler(new THREE.Euler(-0.42, 0, 0));
          inst.mesh.quaternion.slerp(_targetQuat, 0.35);
          inst.mesh.scale.setScalar(1.12);
        } else {
          inst.mesh.position.lerp(inst.targetPos, alpha);
          _targetQuat.setFromEuler(inst.targetEuler);
          inst.mesh.quaternion.slerp(_targetQuat, alpha);
          const s = THREE.MathUtils.lerp(
            inst.mesh.scale.x,
            inst.targetScale,
            alpha
          );
          inst.mesh.scale.setScalar(s);
        }
      });

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      domEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      resizeObserver.disconnect();
      controls.dispose();
      sharedTileGeo.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Isolated WebGL Canvas Mount Container */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Subtle Floating Interaction Tooltip (No backdrop-blur over WebGL) */}
      {hoveredHint && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-md bg-[#18110B]/95 border border-amber-500/30 text-amber-100 text-xs font-medium shadow-lg whitespace-nowrap">
          {hoveredHint}
        </div>
      )}
    </div>
  );
};
