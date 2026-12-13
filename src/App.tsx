/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Trophy,
  Gamepad2,
  Users,
  UserPlus,
  X,
  Play,
  RotateCcw,
  ArrowRight,
  TrendingUp,
  Award,
  Layers,
  LayoutGrid,
  Copy,
  Camera,
  ChevronLeft,
  ChevronRight,
  History,
  Sparkles,
} from "lucide-react";
import { io, Socket } from "socket.io-client";

import { Color, Tile, Player, Combination, GameMode, GamePhase, GameState } from "./types";
import { useSound } from "./hooks/useSound";
import { useStats } from "./hooks/useStats";
import { OkeyTable3D, CameraPreset } from "./three/OkeyTable3D";

import {
  createDeck,
  shuffle,
  determineOkey,
  isWildcard,
  getEffectiveTile,
  calculateDiscardPenalty,
  calculateSetScore,
  isValidGroup,
  isValidRun,
  findBestSets,
  findPairs,
  calculateHandTotal,
  sortByPairs,
  sortBySets,
  getContiguousPairs,
  getContiguousSets,
  canProcessTile,
  canSwapOkey,
  isPlayableAnywhere,
  aiTakeTurn,
  calculateFinalScores,
  getFinishType,
} from "./logic/okeyEngine";

const COLOR_LABELS: Record<Color, string> = {
  [Color.RED]: "Kırmızı",
  [Color.YELLOW]: "Sarı",
  [Color.BLACK]: "Siyah",
  [Color.BLUE]: "Mavi",
  [Color.JOKER]: "Sahte Okey",
};

export default function App() {
  const { sounds, enabled: soundEnabled, toggleSound } = useSound();
  const { stats, recordGame, resetStats, winRate } = useStats();

  const [selectedTiles, setSelectedTiles] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"game" | "rules" | "stats">("game");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("player");
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showLogsDrawer, setShowLogsDrawer] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  // Connection states
  const [isMultiplayer, setIsMultiplayer] = useState(false);
  const [playerName, setPlayerName] = useState(() => {
    try {
      return localStorage.getItem("okey101_player_name") || "Oyuncu";
    } catch {
      return "Oyuncu";
    }
  });
  const [roomId, setRoomId] = useState("");
  const [lobbyPlayers, setLobbyPlayers] = useState<
    { socketId: string; name: string; isReady: boolean }[]
  >([]);
  const [mySeatIndex, setMySeatIndex] = useState(0);

  const socketRef = useRef<Socket | null>(null);
  const [gameState, setLocalGameState] = useState<GameState | null>(null);
  const [showPlayableHighlights, setShowPlayableHighlights] = useState<boolean>(true);
  const botPlayTimerRef = useRef<NodeJS.Timeout | null>(null);
  const noticeTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNoticeMessage(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      setNoticeMessage(null);
    }, 4000);
  }, []);

  // Keyboard shortcut 'H' to collapse/expand bottom dock in 3D view
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key.toLowerCase() === "h") {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleNameChange = (val: string) => {
    setPlayerName(val);
    try {
      localStorage.setItem("okey101_player_name", val);
    } catch {}
  };

  const connectSocket = () => {
    if (socketRef.current) return;
    const socketUrl = window.location.origin;
    const socket = io(socketUrl, {
      reconnectionAttempts: 3,
      timeout: 5000,
    });

    socketRef.current = socket;

    socket.on("roomCreated", (id: string) => {
      setRoomId(id);
    });

    socket.on("joinedRoom", (id: string) => {
      setRoomId(id);
    });

    socket.on(
      "roomUpdated",
      (roomData: {
        id: string;
        players: { socketId: string; name: string; isReady: boolean }[];
      }) => {
        setLobbyPlayers(roomData.players);
      }
    );

    socket.on(
      "gameStarted",
      ({ state, mySeatIndex: seat }: { state: GameState; mySeatIndex: number }) => {
        setLocalGameState(state);
        setMySeatIndex(seat);
        setSelectedTiles([]);
        sounds.deal();
      }
    );

    socket.on("gameStateUpdated", (state: GameState) => {
      setLocalGameState(state);
    });

    socket.on("connect_error", () => {
      showNotice(
        "Çevrimiçi sunucuya bağlanılamadı. Tek oyunculu modu başlatabilirsiniz."
      );
    });
  };

  const disconnectSocket = () => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setRoomId("");
    setLobbyPlayers([]);
    setLocalGameState(null);
  };

  const handleCreateRoom = () => {
    connectSocket();
    if (socketRef.current) {
      socketRef.current.emit("createRoom", { playerName });
    }
  };

  const handleJoinRoom = () => {
    if (!roomId.trim()) return;
    connectSocket();
    if (socketRef.current) {
      socketRef.current.emit("joinRoom", {
        roomId: roomId.toUpperCase(),
        playerName,
      });
    }
  };

  const handleStartOnlineGame = () => {
    if (socketRef.current && roomId) {
      socketRef.current.emit("startGame", roomId);
    }
  };

  const updateGameState = useCallback(
    (nextState: GameState) => {
      setLocalGameState(nextState);
      if (isMultiplayer && socketRef.current && roomId) {
        socketRef.current.emit("gameAction", {
          roomId,
          action: { type: "SYNC_STATE", newState: nextState },
        });
      }
    },
    [isMultiplayer, roomId]
  );

  const handleStartOfflineGame = (mode: GameMode = GameMode.STANDARD) => {
    disconnectSocket();
    setIsMultiplayer(false);

    const deck = shuffle(createDeck());
    let indicator = deck.pop()!;
    while (indicator.color === Color.JOKER) {
      deck.unshift(indicator);
      indicator = deck.pop()!;
    }
    const okeyTile = determineOkey(indicator);

    const players: Player[] = [];
    const botPool = [
      "Ahmet Usta",
      "Ayşe Hanım",
      "Mehmet Bey",
      "Caner",
      "Selin",
      "Burak",
      "Zeynep",
      "Murat Dayı",
      "Deniz",
      "Kaan",
      "Hakan",
      "Yasemin",
    ];
    const shuffledPool = shuffle(botPool);
    const botNames = [shuffledPool[0], shuffledPool[1], shuffledPool[2]];

    for (let i = 0; i < 4; i++) {
      const isAI = i !== 0;
      const name = isAI ? botNames[i - 1] : playerName;
      const tileCount = i === 0 ? 22 : 21;
      const hand = Array.from({ length: 30 }, (_, idx) =>
        idx < tileCount ? deck.pop()! : null
      );

      players.push({
        id: isAI ? `bot-${i}` : "localhost",
        name,
        hand,
        openedSets: [],
        openedPairs: [],
        score: 0,
        isAI,
        hasOpened: false,
        openedWithType: null,
        openedWithPairs: false,
        lastOpenScore: 0,
        canUndoOpen: false,
        hasUndoneThisRound: false,
        currentTurnOpenedTileIds: [],
        openedThisTurn: false,
      });
    }

    players.forEach((p) => {
      p.hand = sortBySets(p.hand, okeyTile);
    });

    const initialGameState: GameState = {
      mode,
      players,
      currentPlayerIndex: 0,
      deck,
      discardPile: [],
      indicator,
      okeyTile,
      phase: GamePhase.DISCARDING,
      lastOpeningScore: 0,
      lastOpeningPairs: 0,
      currentOpenScore: 0,
      currentOpenPairs: 0,
      winnerId: null,
      logs: [
        `3B Kahvehane masasında yeni oyun başladı. Gösterge: ${COLOR_LABELS[indicator.color]} ${indicator.number}, Okey: ${COLOR_LABELS[okeyTile.color]} ${okeyTile.number}`,
      ],
      hasDoubleOpen: false,
      hasOkeyDiscard: false,
      hasContinuationDiscard: false,
      hasHandFinish: false,
      noOneOpened: false,
      roundNumber: 1,
      cumulativeScores: {},
    };

    setLocalGameState(initialGameState);
    setMySeatIndex(0);
    setSelectedTiles([]);
    setActiveTab("game");
    sounds.deal();
  };

  const handleStartNextRound = () => {
    if (!gameState) return;
    const nextRoundNumber = (gameState.roundNumber || 1) + 1;

    const deck = shuffle(createDeck());
    let indicator = deck.pop()!;
    while (indicator.color === Color.JOKER) {
      deck.unshift(indicator);
      indicator = deck.pop()!;
    }
    const okeyTile = determineOkey(indicator);

    const starterIndex = (4 - ((nextRoundNumber - 1) % 4)) % 4;
    const players = gameState.players.map((p, i) => {
      const tileCount = i === starterIndex ? 22 : 21;
      const hand = Array.from({ length: 30 }, (_, idx) =>
        idx < tileCount ? deck.pop()! : null
      );
      const sortedHand = sortBySets(hand, okeyTile);
      return {
        ...p,
        hand: sortedHand,
        openedSets: [],
        openedPairs: [],
        hasOpened: false,
        openedWithType: null,
        openedWithPairs: false,
        lastOpenScore: 0,
        lastDiscardedTile: null,
        drawnFromDiscardTile: null,
        canUndoOpen: false,
        hasUndoneThisRound: false,
        currentTurnOpenedTileIds: [],
        openedThisTurn: false,
      };
    });

    const initialGameState: GameState = {
      ...gameState,
      players,
      currentPlayerIndex: starterIndex,
      deck,
      discardPile: [],
      indicator,
      okeyTile,
      phase: GamePhase.DISCARDING,
      lastOpeningScore: 0,
      lastOpeningPairs: 0,
      currentOpenScore: 0,
      currentOpenPairs: 0,
      winnerId: null,
      logs: [
        ...gameState.logs,
        `Yeni El Başladı (El ${nextRoundNumber}) — Başlayan: ${players[starterIndex].name}`,
        `Gösterge: ${COLOR_LABELS[indicator.color]} ${indicator.number}, Okey: ${COLOR_LABELS[okeyTile.color]} ${okeyTile.number}`,
      ],
      hasDoubleOpen: false,
      hasOkeyDiscard: false,
      hasContinuationDiscard: false,
      hasHandFinish: false,
      noOneOpened: false,
      roundNumber: nextRoundNumber,
    };

    setLocalGameState(initialGameState);
    setMySeatIndex(0);
    setSelectedTiles([]);
    sounds.deal();
  };

  // Bot turn simulation loop
  useEffect(() => {
    if (!gameState || gameState.phase === GamePhase.FINISHED || isMultiplayer)
      return;

    const activeBot = gameState.players[gameState.currentPlayerIndex];
    if (activeBot && activeBot.isAI) {
      if (botPlayTimerRef.current) clearTimeout(botPlayTimerRef.current);
      botPlayTimerRef.current = setTimeout(() => {
        const nextStateDelta = aiTakeTurn(gameState);
        if (nextStateDelta) {
          const merged = { ...gameState, ...nextStateDelta } as GameState;

          if (nextStateDelta.phase === GamePhase.FINISHED) {
            const finisherId = merged.winnerId || null;
            const discardedTile = finisherId
              ? merged.players.find((p) => p.id === finisherId)
                  ?.lastDiscardedTile || null
              : null;

            const finalScoresResult = calculateFinalScores(
              merged,
              finisherId,
              discardedTile
            );
            merged.players.forEach((p) => {
              p.score = finalScoresResult[p.id];
            });

            sounds.win();
            const userPlayer = merged.players.find((p) => p.id === "localhost");
            const playerWon = merged.winnerId === "localhost";
            const userScore = userPlayer ? userPlayer.score : 202;
            recordGame(playerWon, userScore);
          } else if (
            nextStateDelta.discardPile &&
            nextStateDelta.discardPile.length > gameState.discardPile.length
          ) {
            sounds.discard();
          }

          updateGameState(merged);
        }
      }, 1150);
    }

    return () => {
      if (botPlayTimerRef.current) clearTimeout(botPlayTimerRef.current);
    };
  }, [gameState, isMultiplayer, updateGameState, recordGame, sounds]);

  const isMyTurn = useMemo(() => {
    if (!gameState) return false;
    return (
      gameState.currentPlayerIndex === mySeatIndex &&
      gameState.phase !== GamePhase.FINISHED
    );
  }, [gameState, mySeatIndex]);

  const activePlayer = useMemo(() => {
    if (!gameState) return null;
    return gameState.players[mySeatIndex];
  }, [gameState, mySeatIndex]);

  const playableIds = useMemo(() => {
    const ids = new Set<string>();
    if (!showPlayableHighlights) return ids;
    if (!gameState || !isMyTurn || gameState.phase !== GamePhase.DISCARDING)
      return ids;
    if (!activePlayer) return ids;

    activePlayer.hand.forEach((t) => {
      if (t && isPlayableAnywhere(t, gameState.players, gameState.okeyTile)) {
        ids.add(t.id);
      }
    });
    return ids;
  }, [gameState, isMyTurn, activePlayer, showPlayableHighlights]);

  // Calculate live arranged set score & pairs count on the player's 3D rack
  const { arrangedSetScore, arrangedPairsCount, remainingHandScore } = useMemo(() => {
    if (!activePlayer || !gameState) {
      return { arrangedSetScore: 0, arrangedPairsCount: 0, remainingHandScore: 0 };
    }
    const groups: Tile[][] = [];
    let currentGroup: Tile[] = [];
    activePlayer.hand.forEach((tile) => {
      if (tile) {
        currentGroup.push(tile);
      } else if (currentGroup.length > 0) {
        groups.push(currentGroup);
        currentGroup = [];
      }
    });
    if (currentGroup.length > 0) groups.push(currentGroup);

    const setScore =
      groups.reduce((total, group) => {
        if (group.length < 3) return total;
        if (isValidRun(group, gameState.okeyTile)) {
          const set = { tiles: group, type: "run" as const, score: 0 };
          return total + calculateSetScore(set, gameState.okeyTile);
        }
        if (isValidGroup(group, gameState.okeyTile)) {
          const set = { tiles: group, type: "group" as const, score: 0 };
          return total + calculateSetScore(set, gameState.okeyTile);
        }
        return total;
      }, 0) + activePlayer.openedSets.reduce((s, set) => s + set.score, 0);

    const contiguousPairs = getContiguousPairs(
      activePlayer.hand,
      gameState.okeyTile
    );
    const allTiles = activePlayer.hand.filter((t): t is Tile => t !== null);
    const autoPairs = findPairs(allTiles, gameState.okeyTile);
    const pairsCount = Math.max(contiguousPairs.length, autoPairs.length);

    const remScore = calculateHandTotal(activePlayer.hand, gameState.okeyTile);

    return {
      arrangedSetScore: setScore,
      arrangedPairsCount: pairsCount,
      remainingHandScore: remScore,
    };
  }, [activePlayer, gameState]);

  const saveTurnSnapshot = (state: GameState) => {
    if (state.turnSnapshot) return state;
    return {
      ...state,
      turnSnapshot: JSON.stringify({
        players: state.players,
        currentOpenScore: state.currentOpenScore,
        currentOpenPairs: state.currentOpenPairs,
      }),
    };
  };

  const handleTileSelectToggle = useCallback(
    (tile: Tile) => {
      if (!isMyTurn) return;
      sounds.select();
      setSelectedTiles((prev) => {
        const exists = prev.includes(tile.id);
        if (exists) return prev.filter((id) => id !== tile.id);
        return [...prev, tile.id];
      });
    },
    [isMyTurn, sounds]
  );

  const handleHandReorder = useCallback(
    (newHand: (Tile | null)[]) => {
      if (!gameState || !activePlayer) return;
      const nextState = { ...gameState };
      nextState.players[mySeatIndex].hand = newHand;
      updateGameState(nextState);
    },
    [gameState, activePlayer, mySeatIndex, updateGameState]
  );

  const handleSortSets = () => {
    if (!gameState || !activePlayer) return;
    sounds.sort();
    const sorted = sortBySets(activePlayer.hand, gameState.okeyTile);
    handleHandReorder(sorted);
  };

  const handleSortPairs = () => {
    if (!gameState || !activePlayer) return;
    sounds.sort();
    const sorted = sortByPairs(activePlayer.hand, gameState.okeyTile);
    handleHandReorder(sorted);
  };

  const handleDrawTile = useCallback(() => {
    if (!isMyTurn || gameState?.phase !== GamePhase.PLAYING) {
      if (isMyTurn && gameState?.phase === GamePhase.DISCARDING) {
        showNotice("Zaten taş çektiniz. Sıranızı tamamlamak için ıstakanızdan bir taş atın.");
      }
      return;
    }
    const nextState = { ...gameState };
    const drawn = nextState.deck.pop();
    if (!drawn) {
      nextState.phase = GamePhase.FINISHED;
      const hasAnyOpened = nextState.players.some((p) => p.hasOpened);
      nextState.noOneOpened = !hasAnyOpened;
      nextState.logs.push(
        hasAnyOpened
          ? "Deste tükendi! El tamamlandı."
          : "Deste tükendi! El kimse açamadan bitti."
      );

      const finalScoresResult = calculateFinalScores(nextState, null, null);
      nextState.players.forEach((p) => {
        p.score = finalScoresResult[p.id];
      });

      sounds.penalty();
      updateGameState(nextState);
      return;
    }

    const hand = [...activePlayer!.hand];
    let emptyIndex = -1;
    for (let i = 29; i >= 0; i--) {
      if (hand[i] === null) {
        emptyIndex = i;
        break;
      }
    }
    if (emptyIndex !== -1) hand[emptyIndex] = drawn;
    else hand.push(drawn);

    nextState.players[mySeatIndex].hand = hand;
    nextState.players[mySeatIndex].lastDrawnTileId = drawn.id;
    nextState.phase = GamePhase.DISCARDING;
    nextState.logs.push(`${playerName} desteden taş çekti.`);
    sounds.draw();

    updateGameState(nextState);
  }, [
    isMyTurn,
    gameState,
    activePlayer,
    mySeatIndex,
    playerName,
    sounds,
    updateGameState,
    showNotice,
  ]);

  const handleTakeDiscard = useCallback(() => {
    if (
      !isMyTurn ||
      gameState?.phase !== GamePhase.PLAYING ||
      gameState.discardPile.length === 0
    ) {
      return;
    }
    const discardTile =
      gameState.discardPile[gameState.discardPile.length - 1];

    const nextState = {
      ...gameState,
      discardPile: [...gameState.discardPile],
      players: gameState.players.map((p) => ({ ...p })),
      logs: [...gameState.logs],
    };
    nextState.discardPile.pop();
    const prevSeatIdx = (mySeatIndex + 3) % 4;
    if (nextState.players[prevSeatIdx]?.lastDiscardedTile?.id === discardTile.id) {
      nextState.players[prevSeatIdx].lastDiscardedTile = null;
    }

    const hand = [...activePlayer!.hand];
    let emptyIndex = -1;
    for (let i = 29; i >= 0; i--) {
      if (hand[i] === null) {
        emptyIndex = i;
        break;
      }
    }
    if (emptyIndex !== -1) hand[emptyIndex] = discardTile;
    else hand.push(discardTile);

    nextState.players[mySeatIndex].hand = hand;
    nextState.players[mySeatIndex].lastDrawnTileId = discardTile.id;
    nextState.phase = GamePhase.DISCARDING;
    nextState.players[mySeatIndex].drawnFromDiscardTile = discardTile;
    nextState.logs.push(
      `${playerName} yerdeki taşı aldı: ${COLOR_LABELS[discardTile.color]} ${discardTile.number}`
    );
    sounds.drawDiscard();

    updateGameState(nextState);
  }, [
    isMyTurn,
    gameState,
    activePlayer,
    mySeatIndex,
    playerName,
    sounds,
    updateGameState,
  ]);

  const handleReturnDiscard = () => {
    if (!isMyTurn || !gameState || !activePlayer?.drawnFromDiscardTile) return;
    const returnedTile = activePlayer.drawnFromDiscardTile;
    const nextState = {
      ...gameState,
      discardPile: [...gameState.discardPile],
      players: gameState.players.map((p) => ({
        ...p,
        hand: [...p.hand],
      })),
      logs: [...gameState.logs],
    };
    const addedIdx = nextState.players[mySeatIndex].hand.findIndex(
      (t) => t?.id === returnedTile.id
    );
    if (addedIdx !== -1) nextState.players[mySeatIndex].hand[addedIdx] = null;
    nextState.discardPile.push(returnedTile);
    const prevSeatIdx = (mySeatIndex + 3) % 4;
    if (nextState.players[prevSeatIdx]) {
      nextState.players[prevSeatIdx].lastDiscardedTile = returnedTile;
    }
    nextState.players[mySeatIndex].drawnFromDiscardTile = null;
    nextState.players[mySeatIndex].lastDrawnTileId = null;
    nextState.phase = GamePhase.PLAYING;
    nextState.logs.push(`${playerName} aldığı taşı yere geri bıraktı.`);
    sounds.sort();
    updateGameState(nextState);
  };

  const handleDiscardTile = useCallback(
    (tileId: string) => {
      if (!isMyTurn || gameState?.phase !== GamePhase.DISCARDING) {
        if (isMyTurn && gameState?.phase === GamePhase.PLAYING) {
          showNotice("Taş atmadan önce desteden veya yerden bir taş çekmelisiniz.");
        }
        return;
      }
      const tileIndex = activePlayer!.hand.findIndex((t) => t?.id === tileId);
      if (tileIndex === -1) return;

      const tile = activePlayer!.hand[tileIndex]!;

      if (activePlayer?.drawnFromDiscardTile?.id === tile.id) {
        showNotice("Yerden aldığınız taşı aynı turda doğrudan geri atamazsınız!");
        return;
      }

      if (
        activePlayer?.drawnFromDiscardTile &&
        !activePlayer?.openedThisTurn &&
        !activePlayer?.hasOpened
      ) {
        showNotice(
          "Yerden taş aldığınız için elinizi açmak zorundasınız. Açamıyorsanız taşı geri bırakıp desteden çekin."
        );
        return;
      }

      const tempHand = [...activePlayer!.hand];
      tempHand[tileIndex] = null;
      const hasWon = tempHand.every((t) => t === null);

      const nextState = { ...gameState };
      const logs = [...nextState.logs];
      let updatedPlayerScore = activePlayer!.score;

      if (!hasWon) {
        const penaltyDetail = calculateDiscardPenalty(
          tile,
          nextState,
          activePlayer!
        );
        if (penaltyDetail.penalty > 0) {
          updatedPlayerScore += penaltyDetail.penalty;
          logs.push(penaltyDetail.reason!);
          showNotice(penaltyDetail.reason!);
          sounds.penalty();
        } else {
          sounds.discard();
        }
      } else {
        sounds.discard();
      }

      nextState.players[mySeatIndex].hand[tileIndex] = null;
      nextState.players[mySeatIndex].score = updatedPlayerScore;
      nextState.players[mySeatIndex].lastDiscardedTile = tile;
      if (hasWon) {
        nextState.hasHandFinish = activePlayer!.openedThisTurn || false;
      }

      nextState.players[mySeatIndex].drawnFromDiscardTile = null;
      nextState.players[mySeatIndex].lastDrawnTileId = null;
      nextState.players[mySeatIndex].currentTurnOpenedTileIds = [];
      nextState.players[mySeatIndex].openedThisTurn = false;
      nextState.players[mySeatIndex].canUndoOpen = false;

      nextState.discardPile.push(tile);
      nextState.logs = [
        ...logs,
        `${playerName} taş attı: ${COLOR_LABELS[tile.color]} ${tile.number}`,
      ];

      if (hasWon) {
        nextState.phase = GamePhase.FINISHED;
        nextState.winnerId = activePlayer!.id;
        const finalScoresResult = calculateFinalScores(
          nextState,
          activePlayer!.id,
          tile
        );

        nextState.players.forEach((p) => {
          p.score = finalScoresResult[p.id];
        });

        const finishLabel = getFinishType(nextState, activePlayer!.id, tile);
        nextState.logs.push(
          `Tebrikler! ${playerName} eli kazandı (${finishLabel}).`
        );
        sounds.win();
        updateGameState(nextState);
        recordGame(true, nextState.players[mySeatIndex].score);
        return;
      }

      if (nextState.deck.length === 0) {
        nextState.phase = GamePhase.FINISHED;
        const hasAnyOpened = nextState.players.some((p) => p.hasOpened);
        nextState.noOneOpened = !hasAnyOpened;
        nextState.logs.push(
          hasAnyOpened
            ? "Deste tükendi! El tamamlandı."
            : "Deste tükendi! El kimse açamadan bitti."
        );

        const finalScoresResult = calculateFinalScores(nextState, null, null);
        nextState.players.forEach((p) => {
          p.score = finalScoresResult[p.id];
        });

        sounds.penalty();
      } else {
        nextState.currentPlayerIndex = (mySeatIndex + 1) % 4;
        nextState.phase = GamePhase.PLAYING;
      }
      nextState.turnSnapshot = null;

      updateGameState(nextState);
      setSelectedTiles([]);
    },
    [
      isMyTurn,
      gameState,
      activePlayer,
      mySeatIndex,
      playerName,
      sounds,
      updateGameState,
      recordGame,
      showNotice,
    ]
  );

  const handleOpenSets = () => {
    if (!isMyTurn || !activePlayer || !gameState) return;
    if (gameState.phase !== GamePhase.DISCARDING) {
      showNotice("El açabilmek için önce desteden veya yerden taş çekmelisiniz.");
      return;
    }

    let tilesToOpen: Tile[] = [];
    let isAutoAll = false;
    let sets: Combination[] = [];

    const minThreshold = activePlayer.hasOpened
      ? 0
      : gameState.mode === GameMode.FOLDING
      ? gameState.currentOpenScore + 1
      : 101;

    if (selectedTiles.length >= 3) {
      tilesToOpen = selectedTiles
        .map((id) => activePlayer.hand.find((t) => t?.id === id)!)
        .filter(Boolean);
      sets = findBestSets(tilesToOpen, gameState.okeyTile);
    } else {
      const contiguous = getContiguousSets(
        activePlayer.hand,
        gameState.okeyTile
      );
      const allTiles = activePlayer.hand.filter((t): t is Tile => t !== null);
      const algorithmicSets = findBestSets(allTiles, gameState.okeyTile);

      const contiguousValue = contiguous.reduce((sum, s) => sum + s.score, 0);
      const algorithmicValue = algorithmicSets.reduce(
        (sum, s) => sum + s.score,
        0
      );

      if (contiguousValue >= minThreshold) {
        sets = contiguous;
      } else if (algorithmicValue >= minThreshold) {
        sets = algorithmicSets;
        isAutoAll = true;
      } else {
        sets = contiguous;
      }
    }

    const openValue = sets.reduce((sum, s) => sum + s.score, 0);

    if (sets.length === 0) {
      showNotice(
        isAutoAll
          ? "Istakanızda açılacak geçerli seri veya grup bulunmuyor."
          : "Seçtiğiniz taşlar geçerli bir seri veya grup oluşturmuyor."
      );
      sounds.penalty();
      return;
    }

    if (openValue < minThreshold) {
      showNotice(
        `Per toplamı (${openValue} sayı), açma barajını (${minThreshold}) geçmiyor.`
      );
      sounds.penalty();
      return;
    }

    let nextState = { ...gameState };
    const usedTileIds = sets.flatMap((s) => s.tiles.map((t) => t.id));

    nextState = saveTurnSnapshot(nextState);

    const loggedPlayer = { ...nextState.players[mySeatIndex] };
    loggedPlayer.hand = loggedPlayer.hand.map((t) =>
      t && usedTileIds.includes(t.id) ? null : t
    );

    const openedFirstTime = !loggedPlayer.hasOpened;
    if (!loggedPlayer.hasOpened) {
      loggedPlayer.hasOpened = true;
      loggedPlayer.openedWithType = "sets";
      loggedPlayer.openedSets = sets;
      loggedPlayer.lastOpenScore = openValue;
    } else {
      loggedPlayer.openedSets = [...loggedPlayer.openedSets, ...sets];
      loggedPlayer.lastOpenScore += openValue;
    }

    if (openedFirstTime) {
      loggedPlayer.openedThisTurn = true;
    }
    loggedPlayer.currentTurnOpenedTileIds = [
      ...loggedPlayer.currentTurnOpenedTileIds,
      ...usedTileIds,
    ];
    loggedPlayer.canUndoOpen = true;

    nextState.players[mySeatIndex] = loggedPlayer;
    nextState.logs.push(`${playerName} 3B masaya seri açtı (${openValue} Puan).`);
    sounds.open();

    updateGameState(nextState);
    setSelectedTiles([]);
  };

  const handleOpenPairs = () => {
    if (!isMyTurn || !activePlayer || !gameState) return;
    if (gameState.phase !== GamePhase.DISCARDING) {
      showNotice("Çift açabilmek için önce desteden veya yerden taş çekmelisiniz.");
      return;
    }

    let tilesToOpen: Tile[] = [];
    let isAutoAll = false;
    let pairs: Tile[][] = [];

    const doubleOpenedInGame =
      gameState.players.some(
        (p) => p.hasOpened && p.openedWithType === "pairs"
      ) || gameState.currentOpenPairs > 0;

    let minThreshold = 5;
    if (activePlayer.hasOpened) {
      if (activePlayer.openedWithType === "pairs") {
        minThreshold = 1;
      } else if (activePlayer.openedWithType === "sets" && doubleOpenedInGame) {
        minThreshold = 1;
      } else {
        minThreshold = 5;
      }
    } else {
      minThreshold =
        gameState.mode === GameMode.FOLDING
          ? gameState.currentOpenPairs + 1
          : 5;
    }

    if (selectedTiles.length >= 2) {
      tilesToOpen = selectedTiles
        .map((id) => activePlayer.hand.find((t) => t?.id === id)!)
        .filter(Boolean);
      pairs = findPairs(tilesToOpen, gameState.okeyTile);
    } else {
      const contiguous = getContiguousPairs(
        activePlayer.hand,
        gameState.okeyTile
      );
      const allTiles = activePlayer.hand.filter((t): t is Tile => t !== null);
      const allHandPairs = findPairs(allTiles, gameState.okeyTile);

      if (contiguous.length >= minThreshold) {
        pairs = contiguous;
      } else if (allHandPairs.length >= minThreshold) {
        pairs = allHandPairs;
        isAutoAll = true;
      } else {
        pairs = contiguous;
      }
    }

    if (pairs.length === 0) {
      showNotice(
        isAutoAll
          ? "Istakanızda geçerli çift bulunmuyor."
          : "Seçtiğiniz taşlar geçerli çift oluşturmuyor."
      );
      sounds.penalty();
      return;
    }

    if (pairs.length < minThreshold) {
      showNotice(
        `Çift sayısı (${pairs.length} çift), barajı (${minThreshold} çift) geçmiyor.`
      );
      sounds.penalty();
      return;
    }

    let nextState = { ...gameState };
    const usedTileIds = pairs.flatMap((p) => p.map((t) => t.id));

    nextState = saveTurnSnapshot(nextState);

    const loggedPlayer = { ...nextState.players[mySeatIndex] };
    loggedPlayer.hand = loggedPlayer.hand.map((t) =>
      t && usedTileIds.includes(t.id) ? null : t
    );

    const openedFirstTime = !loggedPlayer.hasOpened;
    if (!loggedPlayer.hasOpened) {
      loggedPlayer.hasOpened = true;
      loggedPlayer.openedWithType = "pairs";
      loggedPlayer.openedPairs = pairs;
      loggedPlayer.lastOpenScore = pairs.length;
      loggedPlayer.openedWithPairs = true;
    } else {
      loggedPlayer.openedPairs = [...loggedPlayer.openedPairs, ...pairs];
      if (loggedPlayer.openedWithType === "pairs") {
        loggedPlayer.lastOpenScore += pairs.length;
      }
    }

    if (openedFirstTime) {
      loggedPlayer.openedThisTurn = true;
    }
    loggedPlayer.currentTurnOpenedTileIds = [
      ...loggedPlayer.currentTurnOpenedTileIds,
      ...usedTileIds,
    ];
    loggedPlayer.canUndoOpen = true;

    nextState.players[mySeatIndex] = loggedPlayer;
    nextState.logs.push(`${playerName} ${pairs.length} çift ile elini açtı!`);
    sounds.open();

    updateGameState(nextState);
    setSelectedTiles([]);
  };

  const handleUndoOpen = () => {
    if (
      !isMyTurn ||
      !gameState ||
      !activePlayer ||
      !activePlayer.canUndoOpen ||
      !gameState.turnSnapshot
    ) {
      return;
    }

    const snapshot = JSON.parse(gameState.turnSnapshot);
    const nextState = { ...gameState };

    nextState.players = snapshot.players;
    nextState.currentOpenScore = snapshot.currentOpenScore;
    nextState.currentOpenPairs = snapshot.currentOpenPairs;

    nextState.players[mySeatIndex].canUndoOpen = false;
    nextState.players[mySeatIndex].openedThisTurn = false;
    nextState.players[mySeatIndex].currentTurnOpenedTileIds = [];
    nextState.turnSnapshot = null;

    nextState.logs.push(`${playerName} bu turdaki açma/işleme hamlesini geri aldı.`);
    sounds.sort();

    updateGameState(nextState);
    setSelectedTiles([]);
  };

  const handleProcessTile = useCallback(
    (
      tile: Tile,
      targetPlayerId: string,
      setIdx: number,
      type: "set" | "pair",
      clickIdx?: number
    ) => {
      if (!isMyTurn || !activePlayer || !gameState) return;
      if (!activePlayer.hasOpened) {
        showNotice(
          "Masadaki perlere taş işleyebilmek için önce kendi elinizi açmış olmalısınız."
        );
        return;
      }

      let nextState = { ...gameState };
      const targetPlayerIndex = nextState.players.findIndex(
        (p) => p.id === targetPlayerId
      );
      if (targetPlayerIndex === -1) return;

      const targetPlayer = nextState.players[targetPlayerIndex];
      const handIndex = activePlayer.hand.findIndex((t) => t?.id === tile.id);
      if (handIndex === -1) return;

      nextState = saveTurnSnapshot(nextState);

      if (type === "set") {
        const set = targetPlayer.openedSets[setIdx];

        if (canProcessTile(tile, set, nextState.okeyTile)) {
          set.tiles.push(tile);

          if (set.type === "run") {
            const addedTile = set.tiles.pop()!;
            const normalIdx = set.tiles.findIndex(
              (t) => !isWildcard(t, nextState.okeyTile)
            );
            if (normalIdx !== -1) {
              const anchorNum = getEffectiveTile(
                set.tiles[normalIdx],
                nextState.okeyTile
              ).number;
              const startNum = anchorNum - normalIdx;
              if (isWildcard(addedTile, nextState.okeyTile)) {
                let preferLeft = startNum > 1;
                if (clickIdx !== undefined && set.tiles.length > 0) {
                  const isLeftHalf = clickIdx < set.tiles.length / 2;
                  if (isLeftHalf && startNum > 1) {
                    preferLeft = true;
                  } else if (
                    !isLeftHalf &&
                    startNum + set.tiles.length - 1 < 13
                  ) {
                    preferLeft = false;
                  } else if (startNum === 1) {
                    preferLeft = false;
                  }
                }
                if (preferLeft) {
                  set.tiles.unshift(addedTile);
                } else {
                  set.tiles.push(addedTile);
                }
              } else {
                const effectiveTile = getEffectiveTile(
                  addedTile,
                  nextState.okeyTile
                );
                if (effectiveTile.number === startNum - 1) {
                  set.tiles.unshift(addedTile);
                } else {
                  set.tiles.push(addedTile);
                }
              }
            } else {
              set.tiles.push(addedTile);
            }
          } else {
            const colorOrder = [
              Color.RED,
              Color.YELLOW,
              Color.BLACK,
              Color.BLUE,
              Color.JOKER,
            ];
            set.tiles.sort((a, b) => {
              if (isWildcard(a, nextState.okeyTile)) return 1;
              if (isWildcard(b, nextState.okeyTile)) return -1;
              return (
                colorOrder.indexOf(a.color) - colorOrder.indexOf(b.color)
              );
            });
          }

          nextState.players[mySeatIndex].hand[handIndex] = null;
          nextState.logs.push(
            `${playerName}, ${targetPlayer.name} oyuncusunun perine taş işledi: ${COLOR_LABELS[tile.color]} ${tile.number}`
          );
          sounds.process();
          nextState.players[mySeatIndex].canUndoOpen = true;

          updateGameState(nextState);
          setSelectedTiles([]);
          return;
        }

        if (canSwapOkey(tile, set, nextState.okeyTile)) {
          let okeyIndex = set.tiles.findIndex((t) =>
            isWildcard(t, nextState.okeyTile)
          );
          if (set.type === "run") {
            const normalIdx = set.tiles.findIndex(
              (t) => !isWildcard(t, nextState.okeyTile)
            );
            if (normalIdx !== -1) {
              const anchorNum = getEffectiveTile(
                set.tiles[normalIdx],
                nextState.okeyTile
              ).number;
              const targetNum = getEffectiveTile(
                tile,
                nextState.okeyTile
              ).number;
              const idx = set.tiles.findIndex(
                (t, i) =>
                  isWildcard(t, nextState.okeyTile) &&
                  anchorNum + (i - normalIdx) === targetNum
              );
              if (idx !== -1) okeyIndex = idx;
            }
          }
          const actualOkeyTile = set.tiles[okeyIndex];

          set.tiles[okeyIndex] = tile;
          nextState.players[mySeatIndex].hand[handIndex] = actualOkeyTile;
          nextState.logs.push(
            `${playerName}, yerdeki okeyi kendi taşıyla değiştirdi!`
          );
          showNotice("Yerdeki Okey taşını alıp ıstakanıza eklediniz!");
          sounds.process();
          nextState.players[mySeatIndex].canUndoOpen = true;

          updateGameState(nextState);
          setSelectedTiles([]);
          return;
        }
      } else if (type === "pair") {
        const pair = targetPlayer.openedPairs[setIdx];
        const hasOkeyInPair = pair.some((t) =>
          isWildcard(t, nextState.okeyTile)
        );

        if (hasOkeyInPair) {
          const normalTile = pair.find(
            (t) => !isWildcard(t, nextState.okeyTile)
          )!;
          const effReal = getEffectiveTile(normalTile, nextState.okeyTile);
          const effInput = getEffectiveTile(tile, nextState.okeyTile);

          if (
            effReal.number === effInput.number &&
            effReal.color === effInput.color
          ) {
            const okeyIdx = pair.findIndex((t) =>
              isWildcard(t, nextState.okeyTile)
            );
            const actualOkeyTile = pair[okeyIdx];

            pair[okeyIdx] = tile;
            nextState.players[mySeatIndex].hand[handIndex] = actualOkeyTile;
            nextState.logs.push(
              `${playerName}, yerdeki çiftten okeyi alıp kendi taşını yerleştirdi.`
            );
            showNotice("Yerdeki çiftten Okey taşını aldınız!");
            sounds.process();

            nextState.players[mySeatIndex].canUndoOpen = true;
            updateGameState(nextState);
            setSelectedTiles([]);
            return;
          }
        }
      }

      showNotice("Seçilen taş bu pere işlenemez ve okey değişimi yapılamaz.");
      sounds.penalty();
    },
    [
      isMyTurn,
      activePlayer,
      gameState,
      mySeatIndex,
      playerName,
      sounds,
      updateGameState,
      showNotice,
    ]
  );

  const handleAutoProcess = useCallback(() => {
    if (!isMyTurn || !activePlayer || !gameState) return;
    if (gameState.phase !== GamePhase.DISCARDING) {
      showNotice(
        "Otomatik işleme yapabilmek için önce desteden veya yerden taş çekmelisiniz."
      );
      return;
    }
    if (!activePlayer.hasOpened) {
      showNotice(
        "Masadaki perlere taş işleyebilmek için önce kendi elinizi açmış olmalısınız."
      );
      return;
    }

    let nextState = saveTurnSnapshot({
      ...gameState,
      players: gameState.players.map((p) => ({
        ...p,
        hand: [...p.hand],
        openedSets: p.openedSets.map((s) => ({ ...s, tiles: [...s.tiles] })),
        openedPairs: p.openedPairs.map((pair) => [...pair]),
      })),
      logs: [...gameState.logs],
    });

    const myPlayer = nextState.players[mySeatIndex];
    const okeyTile = nextState.okeyTile;
    let processCount = 0;
    let swapCount = 0;
    let madeProgress = true;

    while (madeProgress) {
      madeProgress = false;

      // 1) Swap any matching normal tile for an Okey on the table
      for (const targetPlayer of nextState.players) {
        for (const set of targetPlayer.openedSets) {
          for (let hIdx = 0; hIdx < myPlayer.hand.length; hIdx++) {
            const tile = myPlayer.hand[hIdx];
            if (!tile || isWildcard(tile, okeyTile)) continue;
            if (canSwapOkey(tile, set, okeyTile)) {
              let okeyIndex = set.tiles.findIndex((t) =>
                isWildcard(t, okeyTile)
              );
              if (set.type === "run") {
                const normalIdx = set.tiles.findIndex(
                  (t) => !isWildcard(t, okeyTile)
                );
                if (normalIdx !== -1) {
                  const anchorNum = getEffectiveTile(
                    set.tiles[normalIdx],
                    okeyTile
                  ).number;
                  const targetNum = getEffectiveTile(tile, okeyTile).number;
                  const idx = set.tiles.findIndex(
                    (t, i) =>
                      isWildcard(t, okeyTile) &&
                      anchorNum + (i - normalIdx) === targetNum
                  );
                  if (idx !== -1) okeyIndex = idx;
                }
              }
              if (okeyIndex !== -1) {
                const actualOkeyTile = set.tiles[okeyIndex];
                set.tiles[okeyIndex] = tile;
                myPlayer.hand[hIdx] = actualOkeyTile;
                nextState.logs.push(
                  `${playerName}, yerdeki perden Okey taşını otomatik takasla aldı.`
                );
                swapCount++;
                madeProgress = true;
                break;
              }
            }
          }
        }

        for (const pair of targetPlayer.openedPairs) {
          for (let hIdx = 0; hIdx < myPlayer.hand.length; hIdx++) {
            const tile = myPlayer.hand[hIdx];
            if (!tile || isWildcard(tile, okeyTile)) continue;
            if (canSwapOkey(tile, { tiles: pair, type: "pair", score: 0 }, okeyTile)) {
              const okeyIdx = pair.findIndex((t) => isWildcard(t, okeyTile));
              if (okeyIdx !== -1) {
                const actualOkeyTile = pair[okeyIdx];
                pair[okeyIdx] = tile;
                myPlayer.hand[hIdx] = actualOkeyTile;
                nextState.logs.push(
                  `${playerName}, yerdeki çiftten Okey taşını otomatik takasla aldı.`
                );
                swapCount++;
                madeProgress = true;
                break;
              }
            }
          }
        }
      }

      // 2) Process normal playable tiles onto opened sets (keep at least 1 tile in hand to discard)
      if (myPlayer.openedWithType !== "pairs") {
        for (const targetPlayer of nextState.players) {
          for (const set of targetPlayer.openedSets) {
            for (let hIdx = 0; hIdx < myPlayer.hand.length; hIdx++) {
              const remainingCount = myPlayer.hand.filter(Boolean).length;
              if (remainingCount <= 1) break;

              const tile = myPlayer.hand[hIdx];
              if (!tile || isWildcard(tile, okeyTile)) continue;

              if (canProcessTile(tile, set, okeyTile)) {
                if (set.type === "run") {
                  const normalIdx = set.tiles.findIndex(
                    (t) => !isWildcard(t, okeyTile)
                  );
                  if (normalIdx !== -1) {
                    const anchorNum = getEffectiveTile(
                      set.tiles[normalIdx],
                      okeyTile
                    ).number;
                    const startNum = anchorNum - normalIdx;
                    const effectiveTile = getEffectiveTile(tile, okeyTile);
                    if (effectiveTile.number === startNum - 1) {
                      set.tiles.unshift(tile);
                    } else {
                      set.tiles.push(tile);
                    }
                  } else {
                    set.tiles.push(tile);
                  }
                } else {
                  set.tiles.push(tile);
                  const colorOrder = [
                    Color.RED,
                    Color.YELLOW,
                    Color.BLACK,
                    Color.BLUE,
                    Color.JOKER,
                  ];
                  set.tiles.sort((a, b) => {
                    if (isWildcard(a, okeyTile)) return 1;
                    if (isWildcard(b, okeyTile)) return -1;
                    return (
                      colorOrder.indexOf(a.color) - colorOrder.indexOf(b.color)
                    );
                  });
                }
                myPlayer.hand[hIdx] = null;
                nextState.logs.push(
                  `${playerName}, ${targetPlayer.name} oyuncusunun perine otomatik taş işledi: ${COLOR_LABELS[tile.color]} ${tile.number}`
                );
                processCount++;
                madeProgress = true;
              }
            }
          }
        }
      }
    }

    if (processCount === 0 && swapCount === 0) {
      showNotice("Masadaki perlere otomatik işlenecek uygun taş bulunamadı.");
      return;
    }

    myPlayer.canUndoOpen = true;
    sounds.process();
    updateGameState(nextState);
    setSelectedTiles([]);

    const parts: string[] = [];
    if (processCount > 0) parts.push(`${processCount} taş işlendi`);
    if (swapCount > 0) parts.push(`${swapCount} Okey alındı`);
    showNotice(`Otomatik işleme tamamlandı: ${parts.join(", ")}.`);
  }, [
    isMyTurn,
    activePlayer,
    gameState,
    mySeatIndex,
    playerName,
    sounds,
    updateGameState,
    showNotice,
  ]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col font-sans bg-[#18110B] text-amber-50">
      {/* STRICT 3-ZONE TOP BAR CONTRACT */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 bg-[#140D08] border-b border-amber-900/30 shrink-0 z-30">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab("game")}
          className="text-lg font-display font-bold tracking-tight text-amber-100 whitespace-nowrap shrink-0 cursor-pointer text-left"
        >
          101 Okey Pro
        </button>

        {/* Zone 2: 4 concise single-line text navigation links */}
        <nav className="flex items-center gap-6 text-sm font-medium text-amber-200/75">
          <button
            type="button"
            onClick={() => setActiveTab("game")}
            className={`hover:text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === "game"
                ? "text-amber-400 underline underline-offset-4"
                : ""
            }`}
          >
            Oyun Masası
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("rules")}
            className={`hover:text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === "rules"
                ? "text-amber-400 underline underline-offset-4"
                : ""
            }`}
          >
            Kurallar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("stats")}
            className={`hover:text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === "stats"
                ? "text-amber-400 underline underline-offset-4"
                : ""
            }`}
          >
            İstatistikler
          </button>
          <button
            type="button"
            onClick={toggleSound}
            className="hover:text-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {soundEnabled ? "Ses: Açık" : "Ses: Kapalı"}
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {gameState ? (
            <button
              type="button"
              onClick={() => setLocalGameState(null)}
              className="px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-500 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Lobiye Dön
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleStartOfflineGame(GameMode.STANDARD)}
              className="px-4 py-2 text-xs font-semibold text-amber-950 bg-amber-500 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Hızlı Başlat
            </button>
          )}
        </div>
      </header>

      {/* MAIN VIEWPORT */}
      <main className="flex-1 relative overflow-hidden min-h-0 flex">
        {activeTab === "game" && !gameState && (
          <div className="flex-1 overflow-y-auto custom-scrollbar flex items-center justify-center p-6">
            <div className="w-full max-w-3xl flex flex-col gap-8 py-4">
              {/* Hero Welcome */}
              <div className="flex flex-col gap-2 text-center items-center">
                <p className="text-xs font-medium text-amber-400/90 tracking-wide">
                  Geleneksel Kahvehane Atmosferi · Three.js 3B Masa ve Istaka
                </p>
                <h1
                  className="text-3xl md:text-4xl font-display font-bold text-amber-50 tracking-tight"
                  style={{ textWrap: "balance" }}
                >
                  Üç Boyutlu Ahşap Masada 101 Okey Deneyimi
                </h1>
                <p className="text-sm text-amber-200/70 max-w-xl leading-relaxed">
                  Taşları 3 boyutlu çift katlı ahşap ıstakanızda fare veya dokunmatik ile tutup dizin, masadaki yeşil çuhaya perlerinizi açın ve farklı kamera açılarıyla kahvehane keyfini yaşayın.
                </p>
              </div>

              {/* Player Name Input */}
              <div className="bg-[#21160E] border border-amber-900/40 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <label
                    htmlFor="player-name-input"
                    className="text-sm font-display font-semibold text-amber-100 block"
                  >
                    Masa Oyuncu Adınız
                  </label>
                  <span className="text-xs text-amber-200/60">
                    Tek oyunculu ve çok oyunculu masalarda görünecek isminiz
                  </span>
                </div>
                <input
                  id="player-name-input"
                  type="text"
                  value={playerName}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="Adınızı girin"
                  className="w-full sm:w-64 px-4 py-2.5 bg-[#140D08] border border-amber-800/50 rounded-lg text-sm font-medium text-amber-50 focus:outline-none focus:border-amber-500 transition-colors"
                />
              </div>

              {/* Single Player Modes */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                <div className="bg-[#21160E] border border-amber-900/40 rounded-xl p-6 flex flex-col justify-between gap-6">
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-amber-400 font-medium">
                      01. Standart Kurallar · 101 Barajı
                    </span>
                    <h2 className="text-xl font-display font-bold text-amber-50">
                      Katlamasız 3B Masa
                    </h2>
                    <p className="text-sm text-amber-200/70 leading-relaxed">
                      Klasik 101 Okey kuralları ile 3 yapay zekâ oyuncusuna karşı oynayın. Sabit 101 sayı veya 5 çift barajı geçerlidir.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStartOfflineGame(GameMode.STANDARD)}
                    className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-amber-950 font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-amber-950" />
                    Katlamasız Oyuna Oturuş Yap
                  </button>
                </div>

                <div className="bg-[#21160E] border border-amber-900/40 rounded-xl p-6 flex flex-col justify-between gap-6">
                  <div className="flex flex-col gap-2">
                    <span className="text-xs text-emerald-400 font-medium">
                      02. Yükselen Baraj · Rekabetçi Mod
                    </span>
                    <h2 className="text-xl font-display font-bold text-amber-50">
                      Katlamalı 3B Masa
                    </h2>
                    <p className="text-sm text-amber-200/70 leading-relaxed">
                      Masada açılan her el bir sonraki oyuncunun açma barajını yükseltir. Stratejik taş saklama ve yüksek heyecan sunar.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleStartOfflineGame(GameMode.FOLDING)}
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <TrendingUp className="w-4 h-4" />
                    Katlamalı Oyuna Oturuş Yap
                  </button>
                </div>
              </div>

              {/* Multiplayer Lobby Card */}
              <div className="bg-[#21160E] border border-amber-900/40 rounded-xl p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs text-amber-400 font-medium">
                      03. Çok Oyunculu Kahvehane Masası
                    </span>
                    <h3 className="text-lg font-display font-bold text-amber-50">
                      Arkadaşlarınızla Aynı 3B Masada Oynayın
                    </h3>
                  </div>
                  <Users className="w-5 h-5 text-amber-400 shrink-0" />
                </div>

                {!roomId ? (
                  <div className="flex flex-col sm:flex-row gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMultiplayer(true);
                        handleCreateRoom();
                      }}
                      className="py-2.5 px-4 bg-amber-900/40 hover:bg-amber-900/60 border border-amber-700/50 text-amber-100 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <UserPlus className="w-4 h-4" />
                      Yeni Masa Kodu Oluştur
                    </button>

                    <div className="flex-1 flex gap-2">
                      <input
                        type="text"
                        value={roomId}
                        onChange={(e) => setRoomId(e.target.value.slice(0, 6))}
                        placeholder="6 Haneli Masa Kodu"
                        className="flex-1 px-3.5 py-2 bg-[#140D08] border border-amber-800/50 rounded-lg font-mono text-xs uppercase text-amber-50 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setIsMultiplayer(true);
                          handleJoinRoom();
                        }}
                        disabled={!roomId.trim()}
                        className="py-2 px-5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-amber-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Masaya Katıl
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 pt-2 border-t border-amber-900/30">
                    <div className="flex items-center justify-between">
                      <div className="text-xs text-amber-200/80">
                        Masa Davet Kodu:{" "}
                        <span className="font-mono font-bold text-amber-400 text-sm select-all">
                          {roomId}
                        </span>{" "}
                        · Katılanlar: {lobbyPlayers.length}/4
                      </div>
                      <button
                        type="button"
                        onClick={disconnectSocket}
                        className="text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        Masadan Ayrıl
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {lobbyPlayers.map((p) => (
                        <div
                          key={p.socketId}
                          className="p-2.5 bg-[#140D08] border border-amber-900/40 rounded-lg text-xs font-medium text-amber-100 truncate"
                        >
                          {p.name}
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleStartOnlineGame}
                      className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-amber-950 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      3B Masayı Başlat <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ACTIVE 3D THREE.JS GAME VIEWPORT */}
        {activeTab === "game" && gameState && (
          <div className="flex-1 flex w-full h-full overflow-hidden">
            {/* Left/Center: Unobstructed 3D Table & Status Overlays */}
            <div className="relative flex-1 min-w-0 h-full overflow-hidden">
              <OkeyTable3D
                gameState={gameState}
                mySeatIndex={mySeatIndex}
                isMyTurn={isMyTurn}
                selectedTiles={selectedTiles}
                playableIds={playableIds}
                cameraPreset={cameraPreset}
                onTileSelectToggle={handleTileSelectToggle}
                onHandReorder={handleHandReorder}
                onDrawTile={handleDrawTile}
                onTakeDiscard={handleTakeDiscard}
                onDiscardTile={handleDiscardTile}
                onProcessTile={handleProcessTile}
                onSortSets={handleSortSets}
                onSortPairs={handleSortPairs}
                onOpenSets={handleOpenSets}
                onOpenPairs={handleOpenPairs}
                onAutoProcess={handleAutoProcess}
                onUndoOpen={handleUndoOpen}
                arrangedSetScore={arrangedSetScore}
                openThreshold={
                  activePlayer?.hasOpened
                    ? 1
                    : gameState.mode === GameMode.FOLDING
                    ? gameState.currentOpenScore + 1
                    : 101
                }
              />

              {/* Top Minimal Spec & Table Status Strip (No backdrop-blur over WebGL) */}
              <div className="pointer-events-none absolute top-3 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2">
                <div className="pointer-events-auto px-3.5 py-2 rounded-lg bg-[#160F0A]/95 border border-amber-900/40 text-xs text-amber-100/90 flex flex-wrap items-center gap-2 shadow-md">
                  <span className="font-display font-semibold text-amber-300">
                    El {gameState.roundNumber || 1}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {gameState.mode === GameMode.FOLDING ? "Katlamalı" : "Standart"}
                  </span>
                  {gameState.okeyTile && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Okey:{" "}
                        <strong className="text-amber-300 font-mono tabular-nums">
                          {COLOR_LABELS[gameState.okeyTile.color]}{" "}
                          {gameState.okeyTile.number}
                        </strong>
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Deste: {gameState.deck.length}
                  </span>
                </div>

                {/* Players Score & Turn Strip */}
                <div className="pointer-events-auto px-3.5 py-2 rounded-lg bg-[#160F0A]/95 border border-amber-900/40 text-xs flex flex-wrap items-center gap-3 shadow-md">
                  {gameState.players.map((p, idx) => {
                    const isTurn = gameState.currentPlayerIndex === idx;
                    const isMe = idx === mySeatIndex;
                    return (
                      <React.Fragment key={p.id}>
                        {idx > 0 && (
                          <span className="text-amber-800" aria-hidden="true">
                            ·
                          </span>
                        )}
                        <div
                          className={`flex items-center gap-1.5 whitespace-nowrap ${
                            isTurn
                              ? "text-amber-300 font-semibold"
                              : "text-amber-100/70"
                          }`}
                        >
                          <span>
                            {p.name}
                            {isMe ? " (Siz)" : ""}
                          </span>
                          <span className="font-mono tabular-nums text-amber-400/90">
                            {p.score}p
                          </span>
                          {p.hasOpened && (
                            <span className="text-emerald-400 font-mono tabular-nums">
                              /{" "}
                              {p.openedWithType === "pairs"
                                ? `${p.lastOpenScore}Ç`
                                : p.lastOpenScore}
                            </span>
                          )}
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Optional Non-Blocking Notice Banner */}
              {noticeMessage && (
                <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg bg-amber-950 border border-amber-500/60 text-amber-100 text-xs font-medium shadow-xl flex items-center gap-2.5">
                  <span>{noticeMessage}</span>
                  <button
                    type="button"
                    onClick={() => setNoticeMessage(null)}
                    className="text-amber-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Collapsible Logs Drawer */}
              {showLogsDrawer && (
                <div className="
                  absolute bottom-4 right-4 z-30
                  w-[min(420px,90%)] max-h-56 bg-[#160F0A] border border-amber-900/50
                  rounded-xl p-3.5 shadow-2xl flex flex-col gap-2
                ">
                  <div className="flex items-center justify-between border-b border-amber-900/30 pb-1.5">
                    <span className="text-xs font-display font-semibold text-amber-200">
                      Masa Hamle Kayıtları
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLogsDrawer(false)}
                      className="text-xs text-amber-400 hover:text-amber-200 cursor-pointer"
                    >
                      Kapat
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto custom-scrollbar space-y-1 text-xs text-amber-100/80 font-mono">
                    {gameState.logs.slice(-18).map((log, i) => (
                      <div key={i} className="py-0.5 border-b border-amber-950/50">
                        {log}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Expand Controls Handle when Right Sidebar is Collapsed */}
              {dockCollapsed && (
                <button
                  type="button"
                  onClick={() => setDockCollapsed(false)}
                  className="absolute right-0 top-1/2 -translate-y-1/2 z-30 px-2 py-3 rounded-l-lg bg-[#160F0A] border border-r-0 border-amber-900/50 text-xs font-medium text-amber-200 hover:text-amber-50 flex flex-col items-center gap-1.5 cursor-pointer shadow-xl"
                  title="Kontrolleri Göster (H)"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span
                    className="text-[11px] tracking-wide whitespace-nowrap"
                    style={{ writingMode: "vertical-rl" }}
                  >
                    Kontroller (H)
                  </span>
                </button>
              )}
            </div>

            {/* VERTICAL RIGHT CONTROL PANEL (Collapsible with H) */}
            {!dockCollapsed && (
              <aside className="w-64 shrink-0 h-full bg-[#160F0A] border-l border-amber-900/40 flex flex-col justify-between p-3 gap-3 overflow-y-auto custom-scrollbar z-30 shadow-2xl">
                <div className="flex flex-col gap-3">
                  {/* Header & Collapse */}
                  <div className="flex items-center justify-between gap-2 border-b border-amber-900/30 pb-2">
                    <span className="text-xs font-semibold text-amber-300 leading-snug">
                      {isMyTurn
                        ? gameState.phase === GamePhase.PLAYING
                          ? "Sıra Sizde · Taş Çekin"
                          : "Sıra Sizde · Açın veya Atın"
                        : `Sıra: ${gameState.players[gameState.currentPlayerIndex]?.name}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDockCollapsed(true)}
                      className="px-2 py-1 rounded-md bg-[#22170F] hover:bg-[#2F2015] border border-amber-900/40 text-[11px] text-amber-200 flex items-center gap-1 shrink-0 cursor-pointer"
                      title="Kontrolleri Gizle (H)"
                    >
                      <span>Gizle</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Live Rack Metrics */}
                  <div className="grid grid-cols-3 gap-1.5 bg-[#1E140D] border border-amber-900/35 rounded-lg p-2 text-center font-mono tabular-nums">
                    <div>
                      <span className="block text-[10px] font-sans text-amber-200/60">
                        Dizili Per
                      </span>
                      <strong className="text-sm text-amber-300">
                        {arrangedSetScore}
                      </strong>
                    </div>
                    <div className="border-x border-amber-900/30">
                      <span className="block text-[10px] font-sans text-amber-200/60">
                        Çift
                      </span>
                      <strong className="text-sm text-amber-300">
                        {arrangedPairsCount}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] font-sans text-amber-200/60">
                        Eldeki
                      </span>
                      <strong className="text-sm text-amber-100">
                        {remainingHandScore}
                      </strong>
                    </div>
                  </div>

                  {/* Primary Turn Actions */}
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={handleDrawTile}
                      disabled={
                        !isMyTurn ||
                        gameState.phase !== GamePhase.PLAYING ||
                        gameState.deck.length === 0
                      }
                      className="w-full px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Desteden Çek ({gameState.deck.length})
                    </button>

                    <button
                      type="button"
                      onClick={handleTakeDiscard}
                      disabled={
                        !isMyTurn ||
                        gameState.phase !== GamePhase.PLAYING ||
                        gameState.discardPile.length === 0
                      }
                      className="w-full px-3 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 disabled:opacity-35 text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Yerden Al
                    </button>

                    {isMyTurn && activePlayer?.drawnFromDiscardTile && (
                      <button
                        type="button"
                        onClick={handleReturnDiscard}
                        className="w-full px-3 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Aldığın Taşı Geri Bırak
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (selectedTiles.length === 1) {
                          handleDiscardTile(selectedTiles[0]);
                        } else {
                          showNotice(
                            "Taş atmak için 3B ıstakanızdan tek bir taş seçin veya taşı sağdaki ıskarta tabağına sürükleyin."
                          );
                        }
                      }}
                      disabled={
                        !isMyTurn || gameState.phase !== GamePhase.DISCARDING
                      }
                      className="w-full px-3 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 disabled:opacity-35 text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Seçili Taşı At
                    </button>
                  </div>

                  {/* Rack Sort & Open Actions */}
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-amber-900/30">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={handleSortSets}
                        className="px-2.5 py-2 rounded-lg text-xs font-medium bg-[#251910] hover:bg-[#302115] border border-amber-800/50 text-amber-100 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <LayoutGrid className="w-3.5 h-3.5 text-amber-400" />
                        Seri Diz
                      </button>

                      <button
                        type="button"
                        onClick={handleSortPairs}
                        className="px-2.5 py-2 rounded-lg text-xs font-medium bg-[#251910] hover:bg-[#302115] border border-amber-800/50 text-amber-100 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Copy className="w-3.5 h-3.5 text-amber-400" />
                        Çift Diz
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={handleOpenSets}
                        disabled={
                          !isMyTurn || gameState.phase !== GamePhase.DISCARDING
                        }
                        className="px-2.5 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-35 text-amber-950 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Seri Aç
                      </button>

                      <button
                        type="button"
                        onClick={handleOpenPairs}
                        disabled={
                          !isMyTurn || gameState.phase !== GamePhase.DISCARDING
                        }
                        className="px-2.5 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 disabled:opacity-35 text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Çift Aç
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleAutoProcess}
                      disabled={
                        !isMyTurn ||
                        gameState.phase !== GamePhase.DISCARDING ||
                        !activePlayer?.hasOpened
                      }
                      className="w-full px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-35 text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Otomatik İşle
                    </button>

                    {activePlayer?.canUndoOpen && (
                      <button
                        type="button"
                        onClick={handleUndoOpen}
                        className="w-full px-3 py-2 rounded-lg text-xs font-semibold bg-rose-900/70 hover:bg-rose-800 text-rose-100 border border-rose-700/50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Hamleyi Geri Al
                      </button>
                    )}
                  </div>

                  {/* Camera Angle Presets */}
                  <div className="flex flex-col gap-1.5 pt-2 border-t border-amber-900/30">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-200/75">
                      <Camera className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>Kamera Açısı</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: "player", label: "Oyuncu Açısı" },
                          { id: "rack", label: "Yakın Istaka" },
                          { id: "top", label: "Kuşbakışı" },
                          { id: "wide", label: "Kahvehane" },
                        ] as { id: CameraPreset; label: string }[]
                      ).map((cam) => (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => setCameraPreset(cam.id)}
                          className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            cameraPreset === cam.id
                              ? "bg-amber-500 text-amber-950 font-semibold"
                              : "bg-[#22170F] text-amber-200/75 hover:text-amber-100 border border-amber-900/35"
                          }`}
                        >
                          {cam.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Bottom Utility Toggles */}
                <div className="flex flex-col gap-1.5 pt-2 border-t border-amber-900/30">
                  <button
                    type="button"
                    onClick={() =>
                      setShowPlayableHighlights((prev) => !prev)
                    }
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      showPlayableHighlights
                        ? "bg-emerald-950/80 border-emerald-600/60 text-emerald-300"
                        : "bg-[#251910] border-amber-900/40 text-amber-200/60"
                    }`}
                  >
                    İşler Vurgusu: {showPlayableHighlights ? "Açık" : "Kapalı"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowLogsDrawer((prev) => !prev)}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#251910] hover:bg-[#302115] border border-amber-900/40 text-amber-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <History className="w-3.5 h-3.5" />
                    Masa Kayıtları ({gameState.logs.length})
                  </button>
                </div>
              </aside>
            )}
          </div>
        )}

        {/* ROUND FINISHED SCOREBOARD MODAL */}
        {gameState && gameState.phase === GamePhase.FINISHED && (
          <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-[#1C120B] border border-amber-800/50 w-full max-w-2xl rounded-xl shadow-2xl p-6 flex flex-col gap-5">
              <div className="flex flex-col items-center text-center gap-1.5 border-b border-amber-900/40 pb-4">
                <Trophy className="w-8 h-8 text-amber-400 mb-1" />
                <h2 className="text-xl font-display font-bold text-amber-50">
                  El Sonu Skorbordu
                </h2>
                <p className="text-xs text-amber-200/70">
                  Mod: {gameState.mode === GameMode.FOLDING ? "Katlamalı" : "Standart"} · El {gameState.roundNumber || 1}
                </p>
              </div>

              <div className="p-3.5 bg-[#140D08] border border-amber-900/40 rounded-lg text-center">
                {gameState.noOneOpened ? (
                  <p className="text-xs text-rose-400 font-semibold">
                    Deste tükendi. Kimse elini açamadığı için herkese +202 ceza puanı yazıldı.
                  </p>
                ) : (
                  (() => {
                    const winner = gameState.players.find(
                      (p) => p.id === gameState.winnerId
                    );
                    const discardedTile = gameState.winnerId
                      ? gameState.players.find(
                          (p) => p.id === gameState.winnerId
                        )?.lastDiscardedTile || null
                      : null;
                    const finishType = getFinishType(
                      gameState,
                      gameState.winnerId,
                      discardedTile
                    );
                    const finishLabel =
                      finishType === "okeyElden"
                        ? "Elden + Okey Atarak (×4 Ceza)"
                        : finishType === "okey"
                        ? "Okey Atarak (×2 Ceza)"
                        : finishType === "elden"
                        ? "Elden Bitirerek (×2 Ceza)"
                        : "Normal Bitiş";
                    return (
                      <p className="text-xs text-emerald-400 font-semibold">
                        Tebrikler! {winner ? winner.name : "Oyuncu"} ({finishLabel}) eli kazandı!
                      </p>
                    );
                  })()
                )}
              </div>

              <div className="flex flex-col gap-2">
                {gameState.players.map((p) => {
                  const isWinner = p.id === gameState.winnerId;
                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 rounded-lg border flex items-center justify-between ${
                        isWinner
                          ? "bg-emerald-950/30 border-emerald-700/60"
                          : "bg-[#140D08] border-amber-900/30"
                      }`}
                    >
                      <div className="flex flex-col">
                        <span className="text-sm font-display font-bold text-amber-50">
                          {p.name} {p.id === "localhost" ? "(Siz)" : ""}
                        </span>
                        <span className="text-xs text-amber-200/70">
                          {isWinner
                            ? "Eli Kazandı"
                            : p.hasOpened
                            ? `Açtı (${p.openedWithType === "pairs" ? `${p.lastOpenScore} Çift` : `${p.lastOpenScore} Puan`})`
                            : "El Açamadı"}
                        </span>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <span className="text-xs text-amber-200/60 block">
                          Kümülatif Ceza
                        </span>
                        <span className="text-base font-bold text-amber-300">
                          {p.score} Puan
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-amber-900/40">
                <button
                  type="button"
                  onClick={() => handleStartOfflineGame(gameState.mode)}
                  className="py-2.5 px-4 bg-[#251910] hover:bg-[#302115] border border-amber-800/50 text-amber-100 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Skorları Sıfırla
                </button>
                <button
                  type="button"
                  onClick={handleStartNextRound}
                  className="py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-amber-950 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-amber-950" />
                  Yeni Ele Geç
                </button>
              </div>
            </div>
          </div>
        )}

        {/* RULES VIEW */}
        {activeTab === "rules" && (
          <div className="flex-1 p-6 overflow-y-auto max-w-4xl mx-auto flex flex-col gap-6 custom-scrollbar">
            <div>
              <h2 className="text-2xl font-display font-bold text-amber-50">
                101 Okey Kuralları ve 3B Masa Kontrolleri
              </h2>
              <p className="text-sm text-amber-200/70 mt-1">
                Üç boyutlu kahvehane masasında taş dizme, el açma ve puanlama rehberi
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="p-5 bg-[#21160E] border border-amber-900/40 rounded-xl flex flex-col gap-2.5">
                <h3 className="font-display font-bold text-base text-amber-100 flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400" />
                  01. El Açma Kuralları
                </h3>
                <ul className="text-sm text-amber-200/80 list-disc list-inside space-y-1.5 leading-relaxed">
                  <li>
                    <strong>Seri Açma:</strong> Istakanızdaki perlerin toplamı en az <strong>101 sayı</strong> olmalıdır (Katlamalı modda bir önceki açılan elin en az 1 sayı üstü).
                  </li>
                  <li>
                    <strong>Çift Açma:</strong> En az <strong>5 çift</strong> ile el açabilirsiniz. Çift açan oyuncunun el sonunda ceza çarpanı 2 kat olarak hesaplanır.
                  </li>
                  <li>
                    Kendi elinizi açmadan masadaki diğer perlere taş işleyemez veya yerdeki okeyi alamazsınız.
                  </li>
                </ul>
              </div>

              <div className="p-5 bg-[#21160E] border border-amber-900/40 rounded-xl flex flex-col gap-2.5">
                <h3 className="font-display font-bold text-base text-amber-100 flex items-center gap-2">
                  <Gamepad2 className="w-4 h-4 text-amber-400" />
                  02. 3B Istaka ve Masa Etkileşimi
                </h3>
                <ul className="text-sm text-amber-200/80 list-disc list-inside space-y-1.5 leading-relaxed">
                  <li>
                    <strong>Taş Sürükleme:</strong> 3B ahşap ıstakanızdaki taşları basılı tutup sürükleyerek 30 yuva arasında istediğiniz gibi dizebilirsiniz.
                  </li>
                  <li>
                    <strong>Taş İşleme ve Okey Alma:</strong> Istakanızdaki bir taşı doğrudan masadaki 3B perin üzerine sürükleyip bırakarak taş işleyebilir veya yerdeki Okey taşını kendi taşınızla takas edebilirsiniz.
                  </li>
                  <li>
                    <strong>Taş Atma:</strong> Atmak istediğiniz taşı sağdaki ıskarta tabağına sürükleyin, taşa çift tıklayın veya seçip "Seçili Taşı At" butonuna basın.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* STATS VIEW */}
        {activeTab === "stats" && (
          <div className="flex-1 p-6 overflow-y-auto max-w-xl mx-auto flex flex-col gap-6 justify-center custom-scrollbar">
            <div className="text-center flex flex-col gap-1">
              <h2 className="text-2xl font-display font-bold text-amber-50">
                Oyuncu İstatistikleri
              </h2>
              <p className="text-sm text-amber-200/70">
                Bu tarayıcıda tamamladığınız 101 Okey maçlarının özeti
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 font-mono tabular-nums">
              <div className="p-5 bg-[#21160E] border border-amber-900/40 rounded-xl">
                <span className="text-xs font-sans text-amber-200/70 block">
                  Toplam Maç
                </span>
                <strong className="text-2xl font-bold text-amber-50 mt-1 block">
                  {stats.totalGames}
                </strong>
              </div>
              <div className="p-5 bg-[#21160E] border border-amber-900/40 rounded-xl">
                <span className="text-xs font-sans text-amber-200/70 block">
                  Kazanma Oranı
                </span>
                <strong className="text-2xl font-bold text-amber-400 mt-1 block">
                  %{winRate}
                </strong>
              </div>
              <div className="p-5 bg-[#21160E] border border-amber-900/40 rounded-xl">
                <span className="text-xs font-sans text-amber-200/70 block">
                  Kazanılan Eller
                </span>
                <strong className="text-2xl font-bold text-emerald-400 mt-1 block">
                  {stats.wins}
                </strong>
              </div>
              <div className="p-5 bg-[#21160E] border border-amber-900/40 rounded-xl">
                <span className="text-xs font-sans text-amber-200/70 block">
                  En İyi Ceza Skoru
                </span>
                <strong className="text-2xl font-bold text-amber-300 mt-1 block">
                  {stats.bestScore !== null ? stats.bestScore : "-"}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={resetStats}
              className="py-2.5 px-4 bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-800/50 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              İstatistikleri Sıfırla
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
