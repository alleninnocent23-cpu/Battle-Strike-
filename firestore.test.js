const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_123";
const BOB_UID = "bob_456";
const CHARLIE_UID = "charlie_789";

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

function past(ms = 2000) {
  return new Date(Date.now() - ms);
}

function validProfile(uid) {
  const ts = past(5000);
  return {
    userId: uid,
    callsign: "GHOST47",
    totalKills: 10,
    totalDeaths: 4,
    matchesPlayed: 3,
    wins: 1,
    xp: 1200,
    lookSens: 1.0,
    ctrlScale: 1.0,
    ctrlOpacity: 0.9,
    gfxLevel: 1,
    createdAt: ts,
    updatedAt: ts,
  };
}

function validRoom(hostId) {
  const ts = past(5000);
  return {
    hostId,
    name: "Warehouse Alpha",
    code: "AB12CD",
    stage: 0,
    status: "ACTIVE",
    maxPlayers: 6,
    playerCount: 1,
    botFill: true,
    memberUids: [hostId],
    createdAt: ts,
    updatedAt: ts,
  };
}

function validPlayerState(uid, roomId) {
  const ts = past(5000);
  return {
    userId: uid,
    roomId,
    callsign: "VIPER",
    x: 2.5,
    y: 0.0,
    z: -3.2,
    ry: 1.2,
    pitch: -0.05,
    hp: 100,
    kills: 2,
    deaths: 1,
    weapon: "rifle",
    alive: true,
    active: true,
    createdAt: ts,
    updatedAt: ts,
  };
}

function validEvent(senderId, roomId, type = "SHOT") {
  return {
    roomId,
    senderId,
    senderName: "VIPER",
    eventType: type,
    weapon: "rifle",
    headshot: type === "HIT",
    damage: type === "HIT" ? 28 : 0,
    ox: 1.0,
    oy: 1.6,
    oz: -2.0,
    dx: 0.0,
    dy: 0.0,
    dz: -1.0,
    createdAt: past(1000),
  };
}

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated users cannot read or write any collection", async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(db.collection("profiles").doc(ALICE_UID).get());
  await assertFails(db.collection("profiles").doc(ALICE_UID).set(validProfile(ALICE_UID)));
  await assertFails(db.collection("rooms").where("status", "in", ["WAITING", "ACTIVE"]).get());
  await assertFails(db.collection("rooms").doc("room_1").set(validRoom(ALICE_UID)));
});

test("Profiles: owner can create/update/read; cross-user denied; ghost fields denied", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();

  await assertSucceeds(aliceDb.collection("profiles").doc(ALICE_UID).set(validProfile(ALICE_UID)));
  await assertSucceeds(aliceDb.collection("profiles").doc(ALICE_UID).get());
  await assertSucceeds(
    aliceDb.collection("profiles").doc(ALICE_UID).update({
      callsign: "STRIKER",
      lookSens: 1.35,
      updatedAt: past(500),
    })
  );

  // Cross-user read & write blocked
  await assertFails(bobDb.collection("profiles").doc(ALICE_UID).get());
  await assertFails(bobDb.collection("profiles").doc(ALICE_UID).update({ callsign: "HACKED", updatedAt: past(500) }));

  // Ghost field & future timestamp blocked
  await assertFails(aliceDb.collection("profiles").doc(ALICE_UID).update({ isAdmin: true, updatedAt: past(500) }));
  await assertFails(aliceDb.collection("profiles").doc(ALICE_UID).update({ updatedAt: new Date(Date.now() + 60000) }));
  await assertFails(aliceDb.collection("profiles").doc("p_bad").set({ ...validProfile("p_bad"), id: "p_bad" }));
});

test("Rooms: create, filtered lobby list, join/leave self, host stage change, terminal lock", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  const charlieDb = testEnv.authenticatedContext(CHARLIE_UID).firestore();

  await assertSucceeds(aliceDb.collection("rooms").doc("room_1").set(validRoom(ALICE_UID)));

  // Matches Kotlin lobby query
  await assertSucceeds(aliceDb.collection("rooms").where("status", "in", ["WAITING", "ACTIVE"]).get());
  // Unfiltered list rejected
  await assertFails(aliceDb.collection("rooms").get());

  // Bob joins (adds only self)
  await assertSucceeds(
    bobDb.collection("rooms").doc("room_1").update({
      memberUids: [ALICE_UID, BOB_UID],
      playerCount: 2,
      updatedAt: past(500),
    })
  );

  // Charlie cannot kick Bob while joining
  await assertFails(
    charlieDb.collection("rooms").doc("room_1").update({
      memberUids: [ALICE_UID, CHARLIE_UID],
      playerCount: 2,
      updatedAt: past(500),
    })
  );

  // Non-host cannot change stage or status
  await assertFails(
    bobDb.collection("rooms").doc("room_1").update({
      stage: 2,
      updatedAt: past(500),
    })
  );

  // Bob leaves (removes self)
  await assertSucceeds(
    bobDb.collection("rooms").doc("room_1").update({
      memberUids: [ALICE_UID],
      playerCount: 1,
      updatedAt: past(400),
    })
  );

  // Host ends room -> terminal state locked
  await assertSucceeds(
    aliceDb.collection("rooms").doc("room_1").update({
      status: "ENDED",
      updatedAt: past(300),
    })
  );
  await assertFails(
    aliceDb.collection("rooms").doc("room_1").update({
      stage: 1,
      updatedAt: past(200),
    })
  );
});

test("Players: owner writes own state; active==true query works; cross-player overwrite denied", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();

  await assertSucceeds(
    aliceDb.collection("rooms").doc("room_1").collection("players").doc(ALICE_UID).set(validPlayerState(ALICE_UID, "room_1"))
  );
  await assertSucceeds(
    aliceDb.collection("rooms").doc("room_1").collection("players").doc(ALICE_UID).update({
      x: 4.1,
      hp: 72,
      updatedAt: past(500),
    })
  );

  // Matches Kotlin active players query
  await assertSucceeds(
    bobDb.collection("rooms").doc("room_1").collection("players").where("active", "==", true).get()
  );

  // Cross-player state tampering blocked
  await assertFails(
    bobDb.collection("rooms").doc("room_1").collection("players").doc(ALICE_UID).update({
      hp: 0,
      updatedAt: past(500),
    })
  );
});

test("Combat events: append-only create/list; spoofing sender and updates denied", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();

  await assertSucceeds(
    aliceDb.collection("rooms").doc("room_1").collection("events").doc("ev_1").set({
      ...validEvent(ALICE_UID, "room_1", "HIT"),
      targetId: BOB_UID,
      targetName: "BRAVO",
    })
  );

  // Matches Kotlin events query
  await assertSucceeds(
    bobDb.collection("rooms").doc("room_1").collection("events").where("roomId", "==", "room_1").get()
  );

  // Spoofed senderId rejected
  await assertFails(
    bobDb.collection("rooms").doc("room_1").collection("events").doc("ev_2").set(validEvent(ALICE_UID, "room_1", "SHOT"))
  );

  // Updates forbidden (append-only)
  await assertFails(
    aliceDb.collection("rooms").doc("room_1").collection("events").doc("ev_1").update({ damage: 100 })
  );
});
