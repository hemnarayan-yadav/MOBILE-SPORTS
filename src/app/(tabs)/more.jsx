// More — the rest of the app (teams, players, news, following, the account)
// and the website's information pages, which open in an in-app browser rather
// than being rebuilt in the app (plan decision D20).
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppText from '../../components/common/AppText.jsx';
import { LanguageSwitcher, ThemeToggle } from '../../components/common/Controls.jsx';
import { Card } from '../../components/common/Layout.jsx';
import { env } from '../../config/env.js';
import { openInstagram } from '../../lib/instagram.js';
import { AUTH_STATUS, useAuthStore } from '../../store/authStore.js';
import { MIN_TOUCH, SPACING } from '../../theme/tokens.js';
import { useTheme } from '../../theme/useTheme.js';
import { ROLES } from '../../utils/constants.js';

// Website paths (frontend/src/routes/routes.jsx) and their labels.
const WEB_PAGES = Object.freeze([
  ['/about', 'nav.about'],
  ['/pricing', 'nav.pricing'],
  ['/faq', 'nav.faq'],
  ['/contact', 'nav.contact'],
  ['/gallery', 'nav.gallery'],
  ['/legal/privacy', 'legal.privacyTitle'],
  ['/legal/terms', 'legal.termsTitle'],
]);

const openWebPage = (path) => WebBrowser.openBrowserAsync(`${env.SITE_URL}${path}`);

// A line between rows, not under the last: the card's own edge closes the list.
function Row({ label, onPress, hint, last = false }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityHint={hint}
      style={({ pressed }) => [
        styles.row,
        { opacity: pressed ? 0.7 : 1, borderBottomColor: colors.border },
        last && styles.lastRow,
      ]}
    >
      <AppText weight="semibold" style={styles.flex}>
        {label}
      </AppText>
      <AppText tone="muted">›</AppText>
    </Pressable>
  );
}

export default function More() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const status = useAuthStore((s) => s.status);
  const role = useAuthStore((s) => s.user?.role);
  const signedIn = status === AUTH_STATUS.AUTHENTICATED;

  // A captain's own desk, or the way to register a team for an account that
  // has none — the same two entries the website puts in its dashboard.
  const teamRows = !signedIn
    ? []
    : role === ROLES.CAPTAIN
      ? [['/captain', 'nav.sectionTeam']]
      : role === ROLES.USER
        ? [['/user/create-team', 'team.createSubmit']]
        : [];

  const appRows = [
    // Offline, and open to everybody: no account, no signal, no server.
    ['/scoreboard', 'app.board.title'],
    ['/ranked-matches', 'nav.rankedMatches'],
    ['/teams', 'nav.teams'],
    ['/players', 'nav.players'],
    ['/news', 'nav.news'],
    ...teamRows,
    ...(signedIn
      ? [
          ['/dashboard/notifications', 'nav.notifications'],
          ['/dashboard/following', 'nav.following'],
        ]
      : []),
    signedIn ? ['/dashboard/profile', 'app.account'] : ['/auth/login', 'nav.login'],
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <AppText variant="heading" accessibilityRole="header">
          {t('nav.more')}
        </AppText>
        <Card>
          {appRows.map(([path, label], index) => (
            <Row
              key={path}
              label={t(label)}
              last={index === appRows.length - 1}
              onPress={() => router.push(path)}
            />
          ))}
        </Card>
        <Card>
          <Row label={t('app.followInstagram')} last onPress={openInstagram} />
        </Card>
        <Card>
          <View style={styles.setting}>
            <AppText style={styles.flex}>{t('common.language')}</AppText>
            <LanguageSwitcher />
          </View>
          <View style={styles.setting}>
            <AppText style={styles.flex}>{t('theme.label')}</AppText>
            <ThemeToggle />
          </View>
        </Card>
        <AppText variant="label" tone="muted">
          {t('app.onWebsite')}
        </AppText>
        <Card>
          {WEB_PAGES.map(([path, label], index) => (
            <Row
              key={path}
              label={t(label)}
              hint={t('app.onWebsite')}
              last={index === WEB_PAGES.length - 1}
              onPress={() => openWebPage(path)}
            />
          ))}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MIN_TOUCH + 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lastRow: { borderBottomWidth: 0 },
  setting: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
});
