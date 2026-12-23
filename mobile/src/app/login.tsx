import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Banner, Button, Card, Field, Screen, Title } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { staffRole, useAuth } from '@/lib/auth';
import type { TokenResponse } from '@/lib/types';

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState('customer@example.com');
  const [password, setPassword] = useState('DemoPass123!');
  const [phone, setPhone] = useState('9000000003');
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);

  function afterLogin(data: TokenResponse) {
    const role = staffRole(data.user);
    if (role) {
      Alert.alert('Signed in', 'Restaurant, delivery, and admin dashboards stay on the PlateRoute website.');
    }
    router.replace('/');
  }

  async function onEmail() {
    if (!email.includes('@')) return Alert.alert('Login', 'Enter a valid email');
    if (password.length < 8) return Alert.alert('Login', 'Password must be at least 8 characters');
    try {
      const data = await api<TokenResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      await login(data.access_token, data.user);
      afterLogin(data);
    } catch (err) {
      Alert.alert('Login', (err as Error).message);
    }
  }

  async function requestOtp() {
    try {
      const data = await api<{ dev_otp?: string; label?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
      if (data.dev_otp) {
        setDevOtp(data.dev_otp);
        Alert.alert('OTP', data.label || 'LOCAL/DEV OTP fallback');
      } else {
        Alert.alert('OTP', 'OTP sent');
      }
    } catch (err) {
      Alert.alert('OTP', (err as Error).message);
    }
  }

  async function verifyOtp() {
    try {
      const data = await api<TokenResponse>('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ phone, code: otp }) });
      await login(data.access_token, data.user);
      afterLogin(data);
    } catch (err) {
      Alert.alert('OTP', (err as Error).message);
    }
  }

  async function google() {
    try {
      const data = await api<TokenResponse>('/auth/google', {
        method: 'POST',
        body: JSON.stringify({ email: 'google.customer@example.com', full_name: 'Google Customer' }),
      });
      await login(data.access_token, data.user);
      if (data.label) Alert.alert('Google', data.label);
      router.replace('/');
    } catch (err) {
      Alert.alert('Google', (err as Error).message);
    }
  }

  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Login</Title>
        <Card>
          <Text style={styles.heading}>Email login</Text>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
          <Button title="Login" onPress={onEmail} />
          <View style={styles.links}>
            <Link href="/register">
              <Text style={styles.link}>Create account</Text>
            </Link>
            <Link href="/forgot-password">
              <Text style={styles.link}>Forgot password</Text>
            </Link>
          </View>
        </Card>
        <Card>
          <Text style={styles.heading}>Mobile OTP / Google</Text>
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Button title="Send OTP" variant="outline" onPress={requestOtp} />
          {devOtp ? <Banner>LOCAL/DEV OTP: {devOtp}</Banner> : null}
          <Field placeholder="OTP" value={otp} onChangeText={setOtp} keyboardType="number-pad" />
          <Button title="Verify OTP" onPress={verifyOtp} />
          <Button title="Continue with Google" variant="secondary" onPress={google} />
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  heading: { fontSize: 18, fontWeight: '700', color: Colors.text },
  links: { flexDirection: 'row', justifyContent: 'space-between' },
  link: { color: Colors.brand, fontWeight: '600' },
});
