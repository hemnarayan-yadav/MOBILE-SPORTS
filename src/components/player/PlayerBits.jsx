// Adapted from frontend/src/components/player/PlayerBits.jsx.
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RADII, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import AppText from '../common/AppText.jsx';
import Avatar from '../common/Avatar.jsx';
import { Card } from '../common/Layout.jsx';

// Role colour tokens, as on the web.
const ROLE_TOKENS = Object.freeze({
  raider: 'raider',
  defender: 'defender',
  all_rounder: 'allrounder',
});

export function PlayingRoleBadge({ role, style }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const color = colors[ROLE_TOKENS[role]];
  if (!color) return null;
  return (
    <View style={[styles.role, { borderColor: color }, style]}>
      <AppText variant="label" weight="semibold" style={{ color }}>
        {t(`playingRole.${role}`)}
      </AppText>
    </View>
  );
}

// A squad member: jersey, photo, name, role.
export function PlayerCard({ member }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { player, jerseyNumber, playingRole, isPlayingSeven } = member;
  return (
    <Pressable
      onPress={() => router.push(`/player/${player.id}`)}
      accessibilityRole="button"
      style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}
    >
      <Card style={styles.playerCard}>
        <Avatar src={player.photoUrl} name={player.name} size="md" />
        <View style={styles.flex}>
          <AppText variant="small" weight="bold" tone="brandStrong">
            #{jerseyNumber}
          </AppText>
          <AppText weight="semibold" numberOfLines={1}>
            {player.name}
          </AppText>
          <View style={styles.badges}>
            <PlayingRoleBadge role={playingRole} />
            {isPlayingSeven ? (
              <AppText variant="label" tone="brandStrong">
                ★ {t('squad.playingSevenShort')}
              </AppText>
            ) : null}
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  role: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 1,
  },
  playerCard: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginTop: 2 },
});
