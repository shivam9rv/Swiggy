import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Banner, Button, Card, Field, Loading, Row, Screen, Title } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rupees } from '@/lib/format';
import type { Cart } from '@/lib/types';
import { useRemote } from '@/lib/use-remote';

export default function CartScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [code, setCode] = useState('WELCOME50');
  const [note, setNote] = useState('');
  const load = useCallback(() => api<Cart>('/cart'), []);
  const { data: cart, error, loading, reload } = useRemote(load, Boolean(user));

  async function qty(id: string, quantity: number) {
    await api(`/cart/items/${id}`, { method: 'PATCH', body: JSON.stringify({ quantity }) });
    reload();
  }

  async function apply() {
    try {
      await api('/cart/coupon', { method: 'POST', body: JSON.stringify({ code }) });
      reload();
    } catch (err) {
      Alert.alert('Coupon', (err as Error).message);
    }
  }

  if (!user) {
    return (
      <Screen>
        <CustomerHeader />
        <View style={styles.content}>
          <Title>Cart</Title>
          <Banner>Login to view your cart and place an order.</Banner>
          <Button title="Login" onPress={() => router.push('/login')} />
        </View>
      </Screen>
    );
  }

  const pricing = cart?.pricing;
  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Cart</Title>
        {loading ? <Loading /> : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        {cart?.restriction_message ? <Banner>{cart.restriction_message}</Banner> : null}
        {cart?.restaurant_name ? <Text style={styles.from}>Ordering from {cart.restaurant_name}</Text> : null}
        {pricing?.lines.map((line) => (
          <Card key={line.cart_item_id}>
            <View style={styles.line}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{line.name}</Text>
                <Text>{rupees(line.line_total)}</Text>
                {line.variant_name ? <Text style={styles.muted}>{line.variant_name}</Text> : null}
                {line.addons?.length ? <Text style={styles.muted}>{line.addons.map((a) => a.name).join(', ')}</Text> : null}
                {line.special_instructions ? <Text style={styles.muted}>{line.special_instructions}</Text> : null}
              </View>
              <View style={styles.qty}>
                <Button title="-" variant="outline" onPress={() => qty(line.cart_item_id, line.quantity - 1)} />
                <Text>{line.quantity}</Text>
                <Button title="+" variant="outline" onPress={() => qty(line.cart_item_id, line.quantity + 1)} />
              </View>
            </View>
          </Card>
        ))}
        <Field value={code} onChangeText={setCode} placeholder="Coupon code" />
        <Button title="Apply coupon" onPress={apply} />
        <Field value={note || cart?.special_instructions || ''} onChangeText={setNote} placeholder="Special instructions for the restaurant" />
        <Button
          title="Save instructions"
          variant="outline"
          onPress={() => api('/cart/instructions', { method: 'POST', body: JSON.stringify({ special_instructions: note }) }).then(reload)}
        />
        {pricing ? (
          <Card>
            <Row label="Subtotal" value={rupees(pricing.subtotal)} />
            <Row label="Taxes" value={rupees(pricing.tax_amount)} />
            <Row label="Delivery" value={rupees(pricing.delivery_fee)} />
            <Row label="Platform fee" value={rupees(pricing.platform_fee)} />
            <Row label="Discount" value={rupees(pricing.discount_amount)} />
            <Row label="Total" value={rupees(pricing.total_amount)} bold />
          </Card>
        ) : null}
        <Button title="Checkout" onPress={() => router.push('/checkout')} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  from: { color: Colors.text, fontWeight: '600' },
  line: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  name: { fontWeight: '700', color: Colors.text },
  muted: { color: Colors.muted, fontSize: 12 },
  qty: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
