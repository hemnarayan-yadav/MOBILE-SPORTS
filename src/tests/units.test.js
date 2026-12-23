import { describeEvent, describeRaid } from '../sports/kabaddi/commentary.js';
import { uploadableImage } from '../utils/mediaFile.js';
import {
  directPlayerSchema,
  playerSearchSchema,
  profileSchemaFor,
  registerProfileSchema,
  teamSchemaFor,
} from '../utils/validation.js';
import { isVersionOlder } from '../utils/version.js';

// A player walking out of play is scored like a tackle nobody made. The app's
// commentary used to have no sentence for it at all, which is what the drift
// check was pointing at.
describe('commentary for a self-out', () => {
  const context = {
    t: (key, params) => `${key}:${JSON.stringify(params ?? {})}`,
    playerName: (id) => `player-${id}`,
    teamName: (side) => `team-${side}`,
  };

  it('names the raider who walked out, instead of calling it an empty raid', () => {
    const sentence = describeRaid(
      { outcome: 'self_out', raider: 'p1', raidingTeam: 'A', allOutTeams: [] },
      context,
    );
    expect(sentence).toContain('commentary.raiderSelfOut');
    expect(sentence).not.toContain('commentary.empty');
  });

  it('keeps a do-or-die raider safe when a defender walked out during the raid', () => {
    const sentence = describeRaid(
      {
        outcome: 'empty',
        isDoOrDie: true,
        defenderSelfOut: true,
        raider: 'p1',
        raidingTeam: 'A',
        allOutTeams: [],
      },
      context,
    );
    expect(sentence).toContain('commentary.safeAfterSelfOut');
    expect(sentence).not.toContain('commentary.doOrDieFail');
  });

  // The app shows the same feed as the web, so it needs the same two words for
  // a tie-breaker; without them it printed the raw key.
  it('describes the tie-breaker being opened and the side it sent through', () => {
    expect(
      describeEvent({ type: 'tie_breaker_started', team: 'B', raidsPerTeam: 5 }, context),
    ).toContain('commentary.tieBreakerStarted');
    expect(
      describeEvent({ type: 'tie_breaker_decided', team: 'A', score: { A: 6, B: 4 } }, context),
    ).toContain('commentary.tieBreakerDecided');
  });

  it('reports somebody walking out while no raid is on, and who takes the point', () => {
    const sentence = describeEvent(
      { type: 'self_out', team: 'A', player: 'p2', pointsTo: 'B', points: 1 },
      context,
    );
    expect(sentence).toContain('commentary.selfOut');
    expect(sentence).toContain('team-B');
  });
});

describe('version comparison (forced update)', () => {
  it('compares versions part by part, numerically', () => {
    expect(isVersionOlder('0.1.0', '0.2.0')).toBe(true);
    expect(isVersionOlder('1.9.0', '1.10.0')).toBe(true);
    expect(isVersionOlder('1.10.0', '1.9.9')).toBe(false);
    expect(isVersionOlder('1.2.3', '1.2.3')).toBe(false);
  });

  it('never locks the app on a malformed value', () => {
    expect(isVersionOlder('0.1.0', 'garbage')).toBe(false);
    expect(isVersionOlder('0.1.0', undefined)).toBe(false);
  });
});

describe('picked photo', () => {
  const asset = { uri: 'file:///a.jpg', mimeType: 'image/jpeg', fileSize: 1024, fileName: 'a.jpg' };

  it('becomes the { uri, name, type } React Native uploads', () => {
    expect(uploadableImage(asset, { maxImageMb: 5 })).toEqual({
      uri: 'file:///a.jpg',
      name: 'a.jpg',
      type: 'image/jpeg',
    });
    expect(
      uploadableImage({ ...asset, fileName: null, mimeType: 'image/png' }, { maxImageMb: 5 }).name,
    ).toBe('photo.png');
  });

  it('refuses what the API would refuse: HEIC and oversized files', () => {
    expect(() => uploadableImage({ ...asset, mimeType: 'image/heic' }, { maxImageMb: 5 })).toThrow(
      expect.objectContaining({ code: 'UNSUPPORTED_FILE_TYPE' }),
    );
    expect(() =>
      uploadableImage({ ...asset, fileSize: 6 * 1024 * 1024 }, { maxImageMb: 5 }),
    ).toThrow(expect.objectContaining({ code: 'FILE_TOO_LARGE', details: { mb: 5 } }));
  });
});

describe('account forms (ported from the web)', () => {
  // Mobile sign-up asks for one thing: the account's name. Password, jersey,
  // email, state and district are not sign-up fields on mobile — they are
  // filled in later on the profile (owner's call, 2026-11-03).
  const signUp = { name: 'Asha' };

  it('asks for the name alone and nothing else', () => {
    expect(registerProfileSchema.safeParse(signUp).success).toBe(true);
    expect(registerProfileSchema.safeParse({ name: 'A' }).success).toBe(false);
    const parsed = registerProfileSchema.parse(signUp);
    expect(parsed.name).toBe('Asha');
    expect(parsed.password).toBeUndefined();
    expect(parsed.confirmPassword).toBeUndefined();
    expect(parsed.jerseyNumber).toBeUndefined();
    expect(parsed.email).toBeUndefined();
    expect(parsed.state).toBeUndefined();
    expect(parsed.district).toBeUndefined();
  });

  it('keeps the phone of a player and the email of an organiser', () => {
    const player = { name: 'Asha', jerseyNumber: '7', email: '', phone: '', avatarUrl: '' };
    const organiser = { name: 'Asha', email: '', phone: '', avatarUrl: '' };
    expect(profileSchemaFor('user', { hasPhone: true }).safeParse(player).success).toBe(false);
    expect(profileSchemaFor('manager', { hasEmail: true }).safeParse(organiser).success).toBe(false);
    expect(profileSchemaFor('admin', { hasEmail: true }).safeParse(organiser).success).toBe(false);
    expect(
      profileSchemaFor('user', { hasPhone: true }).safeParse({ ...player, phone: '+919876543210' })
        .success,
    ).toBe(true);
    // An organiser has no player profile, so the schema never asks for a jersey
    // number and would not send one.
    expect(
      profileSchemaFor('manager', { hasEmail: true }).parse({
        ...organiser,
        email: 'a@b.com',
        jerseyNumber: '7',
      }).jerseyNumber,
    ).toBeUndefined();
  });

  // The player half of the profile: optional, and never blocking completion.
  it('accepts a profile with no birthday, height or weight, and refuses silly ones', () => {
    const schema = profileSchemaFor('user', { hasPhone: true });
    const base = {
      name: 'Asha',
      jerseyNumber: '7',
      email: '',
      phone: '+919876543210',
      avatarUrl: '',
      dob: '',
      heightCm: '',
      weightKg: '',
    };
    const parsed = schema.parse(base);
    expect(parsed.heightCm).toBeNull();
    expect(parsed.weightKg).toBeNull();
    expect(schema.safeParse({ ...base, heightCm: '40' }).success).toBe(false);
    expect(schema.safeParse({ ...base, weightKg: '500' }).success).toBe(false);
    expect(schema.safeParse({ ...base, dob: '21-04-1999' }).success).toBe(false);
    expect(schema.parse({ ...base, dob: '1999-04-21', heightCm: '175' }).heightCm).toBe(175);
  });

  // A player with no account, added straight into the squad: name, Indian
  // mobile number and jersey are required, the location is not.
  it('asks the direct add for a name, an Indian mobile and a jersey number', () => {
    const base = {
      name: 'Ravi Kumar',
      phone: '+919876543210',
      jerseyNumber: '12',
      playingRole: 'raider',
      state: '',
      district: '',
    };
    expect(directPlayerSchema.safeParse(base).success).toBe(true);
    expect(directPlayerSchema.safeParse({ ...base, phone: '+15551234567' }).success).toBe(false);
    expect(directPlayerSchema.safeParse({ ...base, jerseyNumber: '' }).success).toBe(false);
    expect(directPlayerSchema.safeParse({ ...base, name: 'R' }).success).toBe(false);
    expect(directPlayerSchema.safeParse({ ...base, name: 'Ram' }).success).toBe(true);
    expect(directPlayerSchema.safeParse({ ...base, name: 'यश' }).success).toBe(true);
    for (const name of ['Om', '12345', 'Ram 🔥', 'www.ram.com']) {
      expect(directPlayerSchema.safeParse({ ...base, name }).success).toBe(false);
    }
  });

  it('needs two characters before it searches for a player', () => {
    expect(playerSearchSchema.safeParse({ query: 'a' }).success).toBe(false);
    expect(playerSearchSchema.safeParse({ query: 'Ravi' }).success).toBe(true);
    expect(playerSearchSchema.safeParse({ query: ' 9876543210 ' }).data.query).toBe('9876543210');
  });
});

describe('a name already stored', () => {
  it('passes an edit that leaves it alone, and only that', () => {
    const team = { name: 'RKC', shortName: 'RKR', city: '', homeGround: '', foundedYear: '', description: '', logoUrl: '' };
    expect(teamSchemaFor('RKC').safeParse(team).success).toBe(true);
    expect(teamSchemaFor('RKC').safeParse({ ...team, name: 'RK2' }).success).toBe(false);
    expect(teamSchemaFor('').safeParse(team).success).toBe(false);
    expect(teamSchemaFor('RKC').safeParse({ ...team, city: '461001' }).success).toBe(false);
  });
});
