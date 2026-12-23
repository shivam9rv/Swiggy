import { Link, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Banner, Button, Card, Loading, Screen, Title } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rupees, statusLabel } from '@/lib/format';
import type { OrderSummary } from '@/lib/types';
import { useRemote } from '@/lib/use-remote';

export default function OrdersScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const load = useCallback(() => api<OrderSummary[]>('/orders'), []);
  const { data, error, loading } = useRemote(load, Boolean(user));
  const orders = data || [];

  async function reorder(id: string) {
    try {
      await api(`/orders/${id}/reorder`, { method: 'POST' });
      router.push('/cart');
    } catch (err) {
      Alert.alert('Reorder', (err as Error).message);
    }
  }

  if (!user) {
    return (
      <Screen>
        <CustomerHeader />
        <View style={styles.content}>
          <Title>Order history</Title>
          <Banner>Login to see your orders.</Banner>
          <Button title="Login" onPress={() => router.push('/login')} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Order history</Title>
        {loading ? <Loading /> : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        {orders.map((order) => (
          <Card key={order.id}>
            <View style={styles.row}>
              <Link href={`/orders/${order.id}`} asChild>
                <Pressable style={{ flex: 1 }}>
                  <Text style={styles.name}>{order.order_number}</Text>
                  <Text style={styles.muted}>{order.restaurant_name}</Text>
                </Pressable>
              </Link>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={styles.status}>{statusLabel(order.status)}</Text>
                <Text>{rupees(order.total_amount)}</Text>
                <Button title="Reorder" variant="outline" onPress={() => reorder(order.id)} />
              </View>
            </View>
          </Card>
        ))}
        {!loading && orders.length === 0 ? <Text style={styles.muted}>No orders yet.</Text> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  row: { flexDirection: 'row', gap: 12 },
  name: { fontWeight: '700', color: Colors.text },
  muted: { color: Colors.muted },
  status: { textTransform: 'capitalize', color: Colors.text },
});
