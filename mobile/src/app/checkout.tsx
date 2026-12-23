import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Banner, Button, Card, Field, Loading, Row, Screen, Title } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rupees } from '@/lib/format';
import { useToast } from '@/lib/toast';
import type { Address, Cart, PublicConfig } from '@/lib/types';
import { useRemote } from '@/lib/use-remote';

const METHODS = ['cod', 'upi', 'card', 'netbanking', 'razorpay'];

export default function CheckoutScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const [addressId, setAddressId] = useState('');
  const [method, setMethod] = useState('cod');
  const [instructions, setInstructions] = useState('');
  const [coupon, setCoupon] = useState('WELCOME50');
  const [newAddr, setNewAddr] = useState({ line1: '', city: 'Ahmedabad', pincode: '380009', lat: '23.0225', lng: '72.5714' });
  const load = useCallback(async () => {
    const [addresses, cart, config] = await Promise.all([
      api<Address[]>('/addresses'),
      api<Cart>('/cart'),
      api<PublicConfig>('/config/public'),
    ]);
    return { addresses, cart, config };
  }, []);
  const { data, error, reload } = useRemote(load, Boolean(user));
  const addresses = data?.addresses || [];
  const cart = data?.cart || null;
  const config = data?.config || null;

  async function addAddress() {
    try {
      const created = await api<Address>('/addresses', {
        method: 'POST',
        body: JSON.stringify({ ...newAddr, label: 'Other', lat: Number(newAddr.lat), lng: Number(newAddr.lng) }),
      });
      setAddressId(created.id);
      reload();
    } catch (err) {
      Alert.alert('Address', (err as Error).message);
    }
  }

  async function place() {
    try {
      const selected = addressId || addresses[0]?.id;
      if (!selected) throw new Error('Add a delivery address');
      const result = await api<{
        order: { id: string };
        payment_id: string;
        payment: { provider: string; fallback?: boolean; label?: string };
      }>('/checkout', {
        method: 'POST',
        body: JSON.stringify({ address_id: selected, payment_method: method, delivery_instructions: instructions }),
      });
      if (method === 'cod') {
        toast.show('Order placed with cash on delivery');
        router.replace(`/orders/${result.order.id}`);
        return;
      }
      if (result.payment.provider === 'local_dev') {
        toast.show(result.payment.label || 'LOCAL/DEV payment fallback');
        const verified = await api<{ order: { id: string } }>(`/payments/${result.payment_id}/local-complete`, { method: 'POST' });
        toast.show('Payment verified on the server');
        router.replace(`/orders/${verified.order.id}`);
        return;
      }
      Alert.alert('Payment', 'Complete Razorpay checkout, then the server will verify the signature.');
      router.replace(`/orders/${result.order.id}`);
    } catch (err) {
      Alert.alert('Checkout', (err as Error).message);
    }
  }

  if (!user) {
    return (
      <Screen>
        <CustomerHeader />
        <View style={{ padding: Spacing.md, gap: Spacing.md }}>
          <Title>Checkout</Title>
          <Banner>Login to checkout.</Banner>
          <Button title="Login" onPress={() => router.push('/login')} />
        </View>
      </Screen>
    );
  }

  const pricing = cart?.pricing;
  const selectedAddress = addressId || addresses[0]?.id;
  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Checkout</Title>
        {error ? <Banner tone="error">{error}</Banner> : null}
        {!cart ? <Loading /> : null}
        {config?.fallback_labels.payments ? <Banner>{config.fallback_labels.payments}</Banner> : null}
        <Card>
          <Text style={styles.heading}>Delivery address</Text>
          {addresses.map((address) => (
            <Pressable key={address.id} onPress={() => setAddressId(address.id)} style={styles.choice}>
              <View style={[styles.radio, selectedAddress === address.id ? styles.radioOn : null]} />
              <Text>
                {address.label}: {address.line1}, {address.city}
              </Text>
            </Pressable>
          ))}
          <Field placeholder="New address" value={newAddr.line1} onChangeText={(line1) => setNewAddr({ ...newAddr, line1 })} />
          <Button title="Save address" variant="outline" onPress={addAddress} />
          <Field placeholder="Delivery instructions" value={instructions} onChangeText={setInstructions} />
          <Field value={coupon} onChangeText={setCoupon} placeholder="Coupon" />
          <Button
            title="Apply coupon"
            variant="outline"
            onPress={() =>
              api('/cart/coupon', { method: 'POST', body: JSON.stringify({ code: coupon }) })
                .then(reload)
                .catch((err) => Alert.alert('Coupon', err.message))
            }
          />
        </Card>
        <Card>
          <Text style={styles.heading}>Payment method</Text>
          {METHODS.map((item) => (
            <Pressable key={item} onPress={() => setMethod(item)} style={styles.choice}>
              <View style={[styles.radio, method === item ? styles.radioOn : null]} />
              <Text style={styles.method}>{item}</Text>
            </Pressable>
          ))}
        </Card>
        {pricing ? (
          <Card>
            <Row label="Subtotal" value={rupees(pricing.subtotal)} />
            <Row label="Taxes" value={rupees(pricing.tax_amount)} />
            <Row label="Delivery" value={rupees(pricing.delivery_fee)} />
            <Row label="Platform fee" value={rupees(pricing.platform_fee)} />
            <Row label="Discount" value={rupees(pricing.discount_amount)} />
            <Row label="Payable" value={rupees(pricing.total_amount)} bold />
          </Card>
        ) : null}
        <Button title="Place order" onPress={place} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  heading: { fontWeight: '700', fontSize: 16, color: Colors.text },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: Colors.border },
  radioOn: { borderColor: Colors.brand, backgroundColor: Colors.brand },
  method: { textTransform: 'uppercase', color: Colors.text },
});
