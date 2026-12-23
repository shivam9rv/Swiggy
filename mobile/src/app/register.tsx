import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Button, Card, Field, Screen, Title } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { TokenResponse } from '@/lib/types';

const ROLES = [
  { id: 'customer', label: 'Customer' },
  { id: 'restaurant', label: 'Restaurant owner' },
  { id: 'delivery_partner', label: 'Delivery partner' },
] as const;

export default function RegisterScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<(typeof ROLES)[number]['id']>('customer');

  async function onSubmit() {
    if (fullName.trim().length < 2) return Alert.alert('Register', 'Enter your name');
    if (!email.includes('@')) return Alert.alert('Register', 'Enter a valid email');
    if (phone.trim().length < 10) return Alert.alert('Register', 'Enter a mobile number');
    if (password.length < 8) return Alert.alert('Register', 'Password must be at least 8 characters');
    try {
      const data = await api<TokenResponse>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ full_name: fullName, email, phone, password, role }),
      });
      await login(data.access_token, data.user);
      if (role !== 'customer') {
        Alert.alert('Account created', 'Restaurant and delivery dashboards stay on the PlateRoute website.');
      }
      router.replace('/');
    } catch (err) {
      Alert.alert('Register', (err as Error).message);
    }
  }

  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Create account</Title>
        <Card>
          <Field label="Full name" value={fullName} onChangeText={setFullName} />
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
          <Text style={styles.label}>Role</Text>
          <View style={styles.roles}>
            {ROLES.map((item) => (
              <Pressable key={item.id} onPress={() => setRole(item.id)} style={[styles.role, role === item.id ? styles.roleOn : null]}>
                <Text style={role === item.id ? styles.roleTextOn : styles.roleText}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
          <Button title="Register" onPress={onSubmit} />
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md },
  label: { fontWeight: '600', color: Colors.text },
  roles: { gap: 8 },
  role: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 12, backgroundColor: Colors.white },
  roleOn: { borderColor: Colors.brand, backgroundColor: '#FFEDD5' },
  roleText: { color: Colors.text },
  roleTextOn: { color: Colors.brandDark, fontWeight: '700' },
});
