import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Banner, Button, Card, Field, Screen, Title } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [devToken, setDevToken] = useState<string | null>(null);

  async function request() {
    try {
      const data = await api<{ dev_reset_token?: string; label?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (data.dev_reset_token) {
        setDevToken(data.dev_reset_token);
        Alert.alert('Reset', data.label || 'LOCAL/DEV SMTP fallback');
      } else {
        Alert.alert('Reset', 'If the account exists, a reset email was sent');
      }
    } catch (err) {
      Alert.alert('Reset', (err as Error).message);
    }
  }

  async function reset() {
    try {
      await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token, password }) });
      Alert.alert('Reset', 'Password updated');
    } catch (err) {
      Alert.alert('Reset', (err as Error).message);
    }
  }

  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Forgot password</Title>
        <Card>
          <Text style={styles.heading}>Forgot password</Text>
          <Field placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" />
          <Button title="Send reset link" onPress={request} />
          {devToken ? <Banner>LOCAL/DEV reset token: {devToken}</Banner> : null}
        </Card>
        <Card>
          <Text style={styles.heading}>Reset password</Text>
          <Field placeholder="Token" value={token} onChangeText={setToken} />
          <Field placeholder="New password" value={password} onChangeText={setPassword} secureTextEntry />
          <Button title="Reset" onPress={reset} />
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md },
  heading: { fontSize: 18, fontWeight: '700', color: Colors.text },
});
