import * as THREE from 'three';
import {
  createClassroom,
  type ClassroomSeat,
  type SnackCabinetDoor,
  type SnackOption,
} from './classroom';
import { FirstPersonControls } from './controls';
import { roles, type RoleId } from './roles';
import { ScoreLedger } from './scores';
import { BITE_DURATION_SECONDS, isTeacherFacingClass, updateBite } from './sneaking';
import './style.css';

const menu = document.querySelector<HTMLElement>('#menu')!;
const game = document.querySelector<HTMLElement>('#game')!;
const canvasHost = document.querySelector<HTMLElement>('#game-canvas')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const pauseMenu = document.querySelector<HTMLElement>('#pause-menu')!;
const resultModal = document.querySelector<HTMLElement>('#result-modal')!;
const resultTitle = document.querySelector<HTMLElement>('#result-title')!;
const resultMessage = document.querySelector<HTMLElement>('#result-message')!;
const roundScoreLabel = document.querySelector<HTMLElement>('#round-score')!;
const totalScoreLabel = document.querySelector<HTMLElement>('#total-score')!;
const resultRoundScore = document.querySelector<HTMLElement>('#result-round-score')!;
const resultTotalScore = document.querySelector<HTMLElement>('#result-total-score')!;
const scoreStorageWarning = document.querySelector<HTMLElement>('#score-storage-warning')!;
const startHint = document.querySelector<HTMLElement>('#start-hint')!;
const roleLabel = document.querySelector<HTMLElement>('#role-label')!;
const snack = document.querySelector<HTMLElement>('#snack')!;
const eatingHud = document.querySelector<HTMLElement>('#eating-hud')!;
const biteMeter = document.querySelector<HTMLElement>('#bite-meter')!;
const biteProgressFill = document.querySelector<HTMLElement>('#bite-progress-fill')!;
const biteProgressLabel = document.querySelector<HTMLElement>('#bite-progress-label')!;
const snackIcon = document.querySelector<HTMLElement>('#snack-icon')!;
const snackCount = document.querySelector<HTMLElement>('#snack-count')!;
const hudHint = document.querySelector<HTMLElement>('#hud-hint')!;
const actionHint = document.querySelector<HTMLElement>('#action-hint')!;
const crosshair = document.querySelector<HTMLElement>('#crosshair')!;
const pointerDot = document.querySelector<HTMLElement>('#pointer-dot')!;
const cabinetPanel = document.querySelector<HTMLElement>('#cabinet-panel')!;
const cabinetPanelText = document.querySelector<HTMLElement>('#cabinet-panel-text')!;
const takeSnackButton = document.querySelector<HTMLButtonElement>('#take-snack-button')!;
const replayButton = document.querySelector<HTMLButtonElement>('#replay-button')!;
const scoreboard = document.querySelector<HTMLElement>('#scoreboard')!;
const scores = new ScoreLedger(() => window.localStorage);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
canvasHost.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdce8f4);
scene.fog = new THREE.Fog(0xdce8f4, 30, 56);
scene.add(new THREE.HemisphereLight(0xffead5, 0xb3a7b8, 2.35));
const sunlight = new THREE.DirectionalLight(0xffdfa9, 2.7);
sunlight.position.set(-5, 10, 4);
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(2048, 2048);
scene.add(sunlight);

const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 100);
const classroom = createClassroom(scene);
const raycaster = new THREE.Raycaster();
const pointerPosition = new THREE.Vector2(0, 0);
let currentRole: RoleId | undefined;
let currentSeat: ClassroomSeat | undefined;
let carriedSnack: SnackOption | undefined;
let snackPortions = 0;
let hasTakenSnack = false;
let primaryHeld = false;
let biteProgress = 0;
let teacherCycleElapsed = 0;
let roundFinished = false;
let pointerInsideCanvas = false;
let inClassroomMode = false;
let mouseLookFallback = false;
let cabinetView = false;
let cabinetTransition = false;
let cabinetClosing = false;
let cabinetReturnPose: ReturnType<FirstPersonControls['getPose']> | undefined;
let hoveredCabinet = false;
let hoveredDoor: SnackCabinetDoor | undefined;
let selectedDoor: SnackCabinetDoor | undefined;
let doorTransition: { closing: SnackCabinetDoor; next?: SnackCabinetDoor } | undefined;
let previousFrame = performance.now();
let controls: FirstPersonControls;

function updateOverlay(paused: boolean): void {
  hud.classList.toggle('hidden', paused);
  pauseMenu.classList.toggle('hidden', !paused);
  startHint.classList.toggle('hidden', paused || document.pointerLockElement === renderer.domElement);
  startHint.textContent = currentRole === 'snacker' && (!inClassroomMode || mouseLookFallback)
    ? 'WASD 移动 · 按住右键转向 · Esc 暂停'
    : '点击画面继续 · Esc 暂停';
  if (paused) actionHint.classList.add('hidden');
}

function refreshScores(): void {
  const roundScore = String(scores.roundScore);
  const totalScore = String(scores.totalScore);
  roundScoreLabel.textContent = roundScore;
  totalScoreLabel.textContent = totalScore;
  resultRoundScore.textContent = roundScore;
  resultTotalScore.textContent = totalScore;
  scoreStorageWarning.classList.toggle('hidden', !scores.persistenceError);
  scoreboard.classList.toggle('hidden', currentRole !== 'snacker');
}

function finishRound(caught: boolean): void {
  if (roundFinished) return;
  roundFinished = true;
  biteProgress = 0;
  scores.finishRound();
  refreshScores();
  controls.pause();
  resultTitle.textContent = caught ? '被老师发现了！' : '成功偷吃！';
  resultMessage.textContent = caught
    ? '老师转过身时，你还在吃零食。'
    : '趁老师背对全班，顺利吃完了零食。';
  resultModal.classList.remove('hidden');
  actionHint.classList.add('hidden');
}

function updateTeacher(delta: number): boolean {
  if (currentRole !== 'snacker' || !currentSeat || roundFinished
    || !pauseMenu.classList.contains('hidden')) return false;
  teacherCycleElapsed += delta;
  const facingClass = isTeacherFacingClass(teacherCycleElapsed);
  classroom.teacher.rotation.y = facingClass ? 0 : Math.PI;
  return facingClass;
}

function isInsideClassroom(): boolean {
  const { x, z } = camera.position;
  return x > -13.6 && x < 13.6 && z > -10.3 && z < 10.2;
}

function refreshSnackHud(): void {
  const hasSnack = currentRole === 'snacker' && currentSeat !== undefined && snackPortions > 0;
  const isEating = hasSnack && primaryHeld && !roundFinished;
  const showBiteMeter = hasSnack && (isEating || biteProgress > 0);
  eatingHud.classList.toggle('hidden', !isEating && !showBiteMeter);
  snack.classList.toggle('hidden', !isEating);
  biteMeter.classList.toggle('hidden', !showBiteMeter);
  snackIcon.textContent = carriedSnack?.icon ?? '🍪';
  snackIcon.setAttribute('aria-label', carriedSnack?.name ?? '零食');
  snackCount.textContent = String(snackPortions);
  refreshBiteMeter();
}

function refreshBiteMeter(): void {
  const percent = Math.min(100, Math.round(biteProgress / BITE_DURATION_SECONDS * 100));
  biteProgressFill.style.width = `${percent}%`;
  biteProgressLabel.textContent = `${percent}%`;
  biteMeter.setAttribute('aria-valuenow', String(percent));
}

function updateHudHint(): void {
  const hint = currentRole === 'snacker' && inClassroomMode
    ? mouseLookFallback
      ? 'W A S D <span>移动</span><b>·</b> 按住右键 <span>转向</span><b>·</b> E <span>坐下/起身</span><b>·</b> 按住左键 <span>吃</span><b>·</b> Esc <span>暂停</span>'
      : 'W A S D <span>移动</span><b>·</b> 鼠标 <span>转向</span><b>·</b> E <span>坐下/起身</span><b>·</b> 按住左键 <span>吃</span><b>·</b> Esc <span>暂停</span>'
    : currentRole === 'snacker'
      ? 'W A S D <span>移动</span><b>·</b> 按住右键 <span>转向</span><b>·</b> 光标 <span>选择</span><b>·</b> Esc <span>暂停</span>'
      : 'W A S D <span>移动</span><b>·</b> 鼠标 <span>转向</span><b>·</b> Esc <span>暂停</span>';
  if (hudHint.innerHTML !== hint) hudHint.innerHTML = hint;
}

function pointerRayAvailable(): boolean {
  if (!pointerInsideCanvas) return false;
  camera.updateMatrixWorld(true);
  classroom.snackCabinet.root.updateWorldMatrix(true, true);
  raycaster.setFromCamera(pointerPosition, camera);
  return true;
}

function findCabinetUnderPointer(): boolean {
  if (!pointerRayAvailable()) return false;
  const { snackCabinet } = classroom;
  if (snackCabinet.bounds.distanceToPoint(camera.position) > 5.2) return false;
  return raycaster.intersectObjects(snackCabinet.hoverTargets, true).length > 0;
}

function findDoorUnderPointer(): SnackCabinetDoor | undefined {
  if (!pointerRayAvailable()) return undefined;
  const targets = classroom.snackCabinet.doors.map((door) => door.hitTarget);
  const [hit] = raycaster.intersectObjects(targets, true);
  if (!hit) return undefined;
  return classroom.snackCabinet.doors.find((door) => door.hitTarget === hit.object);
}

function findSeatInView(): ClassroomSeat | undefined {
  if (currentRole !== 'snacker' || currentSeat) return undefined;
  camera.updateMatrixWorld(true);
  const targets = classroom.seats.map((seat) => seat.target);
  raycaster.setFromCamera(pointerPosition, camera);
  const [hit] = raycaster.intersectObjects(targets, true);
  if (!hit || hit.distance > 2.8) return undefined;
  return classroom.seats.find((seat) => seat.target === hit.object);
}

function updateCabinetHover(): void {
  const { snackCabinet } = classroom;
  hoveredCabinet = false;
  hoveredDoor = undefined;
  const paused = !pauseMenu.classList.contains('hidden');

  if (currentRole === 'snacker' && !paused && !cabinetView && !cabinetTransition && !inClassroomMode) {
    hoveredCabinet = findCabinetUnderPointer();
  } else if (currentRole === 'snacker' && !paused && cabinetView && !cabinetTransition) {
    hoveredDoor = findDoorUnderPointer();
  }

  snackCabinet.outline.visible = hoveredCabinet;
  if (hoveredCabinet) snackCabinet.outline.update();
  for (const door of snackCabinet.doors) {
    door.highlight.visible = cabinetView && hoveredDoor === door;
    if (door.highlight.visible) door.highlight.update();
  }
}

function refreshCabinetUi(): void {
  const freePointerVisible = currentRole === 'snacker' && !inClassroomMode
    && pauseMenu.classList.contains('hidden') && pointerInsideCanvas;
  pointerDot.classList.toggle('hidden', !freePointerVisible);
  crosshair.classList.toggle('hidden', currentRole === 'snacker' && (!inClassroomMode || cabinetView));

  cabinetPanel.classList.toggle('hidden', !cabinetView || cabinetTransition);
  const canTake = Boolean(selectedDoor?.open) && !hasTakenSnack && !doorTransition;
  takeSnackButton.classList.toggle('hidden', !canTake);
  if (doorTransition?.next) {
    const text = `正在合上${doorTransition.closing.snack.name}，准备打开${doorTransition.next.snack.name}`;
    if (cabinetPanelText.textContent !== text) cabinetPanelText.textContent = text;
  } else if (doorTransition) {
    const text = '正在合上柜门';
    if (cabinetPanelText.textContent !== text) cabinetPanelText.textContent = text;
  } else if (selectedDoor) {
    const text = hasTakenSnack
      ? '每局只能带走一份零食'
      : `已打开：${selectedDoor.snack.name}`;
    if (cabinetPanelText.textContent !== text) cabinetPanelText.textContent = text;
    const buttonText = `拿走${selectedDoor.snack.name}`;
    if (takeSnackButton.textContent !== buttonText) takeSnackButton.textContent = buttonText;
  } else {
    const text = '选择一格，看看里面有什么';
    if (cabinetPanelText.textContent !== text) cabinetPanelText.textContent = text;
  }
}

function showCabinetView(): void {
  if (cabinetView || cabinetTransition) return;
  cabinetReturnPose = controls.getPose();
  cabinetView = true;
  cabinetTransition = true;
  startHint.classList.add('hidden');
  selectedDoor = classroom.snackCabinet.doors.find((door) => door.open);
  controls.moveCameraTo({
    position: [11.2, 1.85, 15.3],
    yaw: Math.PI / 2,
    pitch: 0,
    fov: 58,
  }, 850, () => {
    cabinetTransition = false;
    updateCabinetHover();
    refreshCabinetUi();
  });
  refreshCabinetUi();
}

function leaveCabinetView(snackToTake?: SnackOption): void {
  if (!cabinetReturnPose || cabinetClosing) return;
  cabinetClosing = true;
  cabinetView = false;
  cabinetTransition = true;
  if (doorTransition) doorTransition.next = undefined;
  selectedDoor = undefined;
  takeSnackButton.classList.add('hidden');
  const returnPose = cabinetReturnPose;
  controls.moveCameraTo(returnPose, 700, () => {
    cabinetView = false;
    cabinetTransition = false;
    cabinetClosing = false;
    cabinetReturnPose = undefined;
    controls.setInteractionLocked(false);
    startHint.textContent = 'WASD 移动 · 按住右键转向 · Esc 暂停';
    startHint.classList.remove('hidden');
    if (snackToTake) {
      carriedSnack = snackToTake;
      snackPortions = 1;
      refreshSnackHud();
    }
    updateCabinetHover();
    refreshCabinetUi();
  });
  refreshCabinetUi();
}

function openCabinetDoor(door: SnackCabinetDoor): void {
  door.open = true;
  door.contents.visible = true;
  door.pivot.userData.targetRotation = door.openAngle;
  selectedDoor = door;
  refreshCabinetUi();
}

function toggleCabinetDoor(door: SnackCabinetDoor): void {
  if (doorTransition) return;
  if (selectedDoor === door) {
    door.open = false;
    door.pivot.userData.targetRotation = 0;
    selectedDoor = undefined;
    doorTransition = { closing: door };
    refreshCabinetUi();
    return;
  }
  if (selectedDoor) {
    const closing = selectedDoor;
    closing.open = false;
    closing.pivot.userData.targetRotation = 0;
    selectedDoor = undefined;
    doorTransition = { closing, next: door };
    refreshCabinetUi();
    return;
  }
  openCabinetDoor(door);
}

function handleCanvasClick(): void {
  if (currentRole !== 'snacker' || cabinetTransition || doorTransition
    || pauseMenu.classList.contains('hidden') === false) return;

  updateCabinetHover();
  if (cabinetView) {
    if (hoveredDoor) toggleCabinetDoor(hoveredDoor);
    return;
  }
  if (!inClassroomMode && hoveredCabinet) showCabinetView();
}

function takeSelectedSnack(): void {
  if (!selectedDoor?.open || hasTakenSnack || doorTransition) return;
  hasTakenSnack = true;
  leaveCabinetView(selectedDoor.snack);
}

controls = new FirstPersonControls(camera, renderer.domElement, classroom.colliders, {
  onPause: () => updateOverlay(true),
  onResume: () => updateOverlay(false),
  onLockError: () => {
    if (currentRole === 'snacker' && inClassroomMode) {
      mouseLookFallback = true;
      controls.setMouseMode('free');
      updateHudHint();
      startHint.textContent = '鼠标锁定不可用：按住右键拖动转向';
    } else {
      startHint.textContent = '鼠标锁定失败，请点击画面或继续按钮重试。';
    }
    startHint.classList.remove('hidden');
  },
  onInteract: () => {
    if (currentRole !== 'snacker') return;
    if (currentSeat) {
      controls.stand(currentSeat.standingPosition);
      currentSeat = undefined;
      teacherCycleElapsed = 0;
      classroom.teacher.rotation.y = Math.PI;
      refreshSnackHud();
      return;
    }
    const seat = findSeatInView();
    if (seat) {
      currentSeat = seat;
      teacherCycleElapsed = 0;
      classroom.teacher.rotation.y = Math.PI;
      controls.sit(seat.sittingPosition, seat.yaw);
    }
  },
  onEscape: () => {
    if (cabinetView && !cabinetClosing) {
      leaveCabinetView();
    } else {
      controls.pause();
    }
  },
  onPrimaryAction: (pressed) => {
    primaryHeld = pressed && currentRole === 'snacker' && currentSeat !== undefined
      && snackPortions > 0 && !roundFinished;
    refreshSnackHud();
  },
});

function resetCabinet(): void {
  for (const door of classroom.snackCabinet.doors) {
    door.open = false;
    door.pivot.rotation.y = 0;
    door.pivot.userData.targetRotation = 0;
    door.contents.visible = false;
    door.highlight.visible = false;
  }
  classroom.snackCabinet.outline.visible = false;
  cabinetView = false;
  cabinetTransition = false;
  cabinetClosing = false;
  cabinetReturnPose = undefined;
  hoveredCabinet = false;
  hoveredDoor = undefined;
  selectedDoor = undefined;
  doorTransition = undefined;
  controls.setInteractionLocked(false);
  refreshCabinetUi();
}

function enterGame(roleId: RoleId): void {
  scores.startRound();
  const role = roles[roleId];
  currentRole = roleId;
  currentSeat = undefined;
  carriedSnack = undefined;
  snackPortions = 0;
  hasTakenSnack = false;
  primaryHeld = false;
  biteProgress = 0;
  teacherCycleElapsed = 0;
  roundFinished = false;
  classroom.teacher.rotation.y = Math.PI;
  resultModal.classList.add('hidden');
  inClassroomMode = false;
  mouseLookFallback = false;
  updateHudHint();
  resetCabinet();
  refreshSnackHud();
  controls.reset(role);
  controls.setMouseMode(roleId === 'snacker' ? 'free' : 'pointer-lock');
  roleLabel.textContent = role.label;
  refreshScores();
  menu.classList.add('hidden');
  game.classList.remove('hidden');
  pauseMenu.classList.add('hidden');
  hud.classList.remove('hidden');
  startHint.classList.toggle('hidden', roleId === 'snacker');
  if (roleId === 'snacker') controls.resume();
  refreshCabinetUi();
}

function returnToMenu(): void {
  controls.disable();
  scores.startRound();
  currentRole = undefined;
  currentSeat = undefined;
  carriedSnack = undefined;
  snackPortions = 0;
  primaryHeld = false;
  biteProgress = 0;
  teacherCycleElapsed = 0;
  roundFinished = false;
  classroom.teacher.rotation.y = Math.PI;
  resultModal.classList.add('hidden');
  inClassroomMode = false;
  mouseLookFallback = false;
  updateHudHint();
  refreshScores();
  resetCabinet();
  refreshSnackHud();
  actionHint.classList.add('hidden');
  pointerDot.classList.add('hidden');
  game.classList.add('hidden');
  menu.classList.remove('hidden');
  pauseMenu.classList.add('hidden');
}

document.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((button) => {
  button.addEventListener('click', () => enterGame(button.dataset.role as RoleId));
});
document.querySelector<HTMLButtonElement>('#resume-button')!.addEventListener('click', () => {
  if (currentRole === 'snacker' && (!inClassroomMode || mouseLookFallback)) {
    controls.resume();
  } else {
    controls.requestPointerLock();
  }
});
document.querySelector<HTMLButtonElement>('#menu-button')!.addEventListener('click', returnToMenu);
takeSnackButton.addEventListener('click', takeSelectedSnack);
replayButton.addEventListener('click', () => enterGame('snacker'));
renderer.domElement.addEventListener('click', handleCanvasClick);
renderer.domElement.addEventListener('pointermove', (event) => {
  const bounds = renderer.domElement.getBoundingClientRect();
  if (inClassroomMode && mouseLookFallback) {
    pointerPosition.set(0, 0);
  } else {
    pointerPosition.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
  }
  pointerInsideCanvas = true;
  pointerDot.style.left = `${event.clientX}px`;
  pointerDot.style.top = `${event.clientY}px`;
});
renderer.domElement.addEventListener('pointerleave', () => {
  if (document.pointerLockElement !== renderer.domElement) pointerInsideCanvas = false;
});

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === renderer.domElement) {
    pointerPosition.set(0, 0);
    pointerInsideCanvas = true;
    pointerDot.classList.add('hidden');
    startHint.classList.add('hidden');
  } else if (currentRole === 'snacker' && inClassroomMode
    && !pauseMenu.classList.contains('hidden')) {
    startHint.classList.remove('hidden');
  }
});

function animate(now: number): void {
  requestAnimationFrame(animate);
  controls.update(now);

  const delta = Math.min((now - previousFrame) / 1000, 0.05);
  const teacherFacingClass = updateTeacher(delta);
  for (const door of classroom.snackCabinet.doors) {
    const targetRotation = Number(door.pivot.userData.targetRotation ?? 0);
    door.pivot.rotation.y = THREE.MathUtils.damp(door.pivot.rotation.y, targetRotation, 9, delta);
    if (doorTransition?.closing === door && Math.abs(door.pivot.rotation.y - targetRotation) < 0.02) {
      door.pivot.rotation.y = targetRotation;
      door.contents.visible = false;
      const next = doorTransition.next;
      doorTransition = undefined;
      if (next) openCabinetDoor(next);
      else refreshCabinetUi();
    }
  }

  if (currentRole === 'snacker' && !inClassroomMode && !cabinetView && isInsideClassroom()) {
    inClassroomMode = true;
    updateHudHint();
    controls.setMouseMode('pointer-lock');
    startHint.textContent = '进入教室后点击画面继续 · Esc 暂停';
    startHint.classList.remove('hidden');
    pointerDot.classList.add('hidden');
  }

  if (currentRole === 'snacker' && currentSeat && snackPortions > 0
    && primaryHeld && isInsideClassroom() && pauseMenu.classList.contains('hidden')) {
    const bite = updateBite(biteProgress, delta, primaryHeld, teacherFacingClass);
    biteProgress = bite.progress;
    if (bite.outcome === 'caught') {
      finishRound(true);
    } else if (bite.outcome === 'success') {
      scores.awardSnack();
      refreshScores();
      snackPortions = 0;
      refreshSnackHud();
      finishRound(false);
    }
  }

  updateCabinetHover();
  refreshCabinetUi();
  actionHint.classList.add('hidden');
  if (pauseMenu.classList.contains('hidden') && currentRole === 'snacker') {
    if (cabinetView) {
      if (!cabinetTransition && hoveredDoor) {
        actionHint.textContent = hoveredDoor.open
          ? `点击关闭${hoveredDoor.snack.name}`
          : `点击打开${hoveredDoor.snack.name}`;
        actionHint.classList.remove('hidden');
      }
    } else if (!inClassroomMode && hoveredCabinet) {
      actionHint.textContent = '点击查看零食柜';
      actionHint.classList.remove('hidden');
    } else if (currentSeat) {
      if (snackPortions > 0 && primaryHeld) {
        actionHint.textContent = `按住左键吃 ${Math.min(100, Math.round(biteProgress / BITE_DURATION_SECONDS * 100))}%`;
      } else if (snackPortions > 0) {
        actionHint.textContent = '按住左键吃';
      } else {
        actionHint.textContent = '按 E 起身';
      }
      actionHint.classList.remove('hidden');
    } else if (findSeatInView()) {
      actionHint.textContent = 'E 坐下';
      actionHint.classList.remove('hidden');
    } else if (snackPortions > 0 && !isInsideClassroom()) {
      actionHint.textContent = '从后门进教室，找个座位';
      actionHint.classList.remove('hidden');
    } else if (snackPortions > 0 && isInsideClassroom()) {
      actionHint.textContent = '靠近课桌，按 E 坐下';
      actionHint.classList.remove('hidden');
    }
  }
  refreshBiteMeter();
  snack.classList.toggle('snack-one-left', snackPortions === 1);
  previousFrame = now;
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

window.addEventListener('beforeunload', () => controls.dispose());
