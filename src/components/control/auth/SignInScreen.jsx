// KhelScore Control's sign-in. Organisers — Admins, Managers and Super Admins —
// sign in with their email address and password only: the server refuses every
// mobile-number (OTP) flow for those roles, so that holding somebody's number can
// never open an account that runs the platform (backend auth.service.js). The
// session uses the app's native transport (api/client.js `startSession`).
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { authApi } from '../../../api/auth.api.js';
import { startSession } from '../../../api/client.js';
import { SPACING } from '../../../theme/tokens.js';
import { apiErrorText } from '../../../utils/apiErrors.js';
import AppText from '../../common/AppText.jsx';
import Button from '../../common/Button.jsx';
import { LanguageSwitcher } from '../../common/Controls.jsx';
import Screen from '../../common/Screen.jsx';
import TextField from '../../common/TextField.jsx';

export default function SignInScreen() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useMutation({ mutationFn: authApi.login, onSuccess: startSession });
  const ready = email.trim().length > 0 && password.length > 0;
  const submit = () => {
    if (ready) login.mutate({ identifier: email.trim(), password });
  };

  // An account that signs in with its mobile number is a player's or a
  // captain's: it belongs in the KhelScore app, not here.
  const refusal =
    login.error?.code === 'PASSWORD_AUTH_NOT_ALLOWED'
      ? t('app.control.notOrganiser')
      : login.error
        ? apiErrorText(t, login.error)
        : null;

  return (
    <Screen title={t('app.control.name')} subtitle={t('app.control.tagline')} hideBack>
      <View style={styles.form}>
        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
        />
        <TextField
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        {refusal ? <AppText tone="danger">{refusal}</AppText> : null}
        <Button onPress={submit} disabled={!ready} loading={login.isPending}>
          {t('auth.loginSubmit')}
        </Button>
        <LanguageSwitcher />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.md },
});
