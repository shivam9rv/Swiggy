import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Banner, Button, Card, Loading, Screen, Title } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api, getToken, wsBase } from '@/lib/api';
import { LIFECYCLE, rupees, statusLabel } from '@/lib/format';
import type { OrderDetail, PublicConfig } from '@/lib/types';
import { useRemote } from '@/lib/use-remote';

export default function OrderTrackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [live, setLive] = useState<{ lat?: string; lng?: string } | null>(null);
  const load = useCallback(async () => {
    const [order, config, notes] = await Promise.all([
      api<OrderDetail>(`/orders/${id}`),
      api<PublicConfig>('/config/public'),
      api<{ id: string; title: string; body: string }[]>('/notifications'),
    ]);
    return { order, config, notes };
  }, [id]);
  const { data, error, refresh } = useRemote(load);
  const order = data?.order || null;
  const config = data?.config || null;
  const notes = data?.notes || [];

  useEffect(() => {
    const timer = setInterval(refresh, 4000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const token = getToken();
    const ws = new WebSocket(`${wsBase()}/ws/orders/${id}?token=${token || ''}`);
    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(String(event.data));
        if (payload.type === 'partner_location') setLive({ lat: payload.lat, lng: payload.lng });
      } catch {
        /* ignore */
      }
      refresh();
    };
    return () => ws.close();
  }, [id, refresh]);

  const reached = useMemo(() => new Set((order?.timeline || []).map((item) => item.to_status)), [order]);
  const lat = live?.lat || order?.partner?.lat || order?.restaurant_lat;
  const lng = live?.lng || order?.partner?.lng || order?.restaurant_lng;
  const moving = Boolean(order?.partner?.lat && order?.partner?.lng);

  async function cancel() {
    try {
      await api(`/orders/${id}/cancel`, { method: 'POST' });
      Alert.alert('Order', 'Cancelled');
      refresh();
    } catch (err) {
      Alert.alert('Order', (err as Error).message);
    }
  }

  async function reorder() {
    try {
      await api(`/orders/${id}/reorder`, { method: 'POST' });
      Alert.alert('Order', 'Items added to cart');
      router.push('/cart');
    } catch (err) {
      Alert.alert('Order', (err as Error).message);
    }
  }

  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Track {order?.order_number || ''}</Title>
        {error ? <Banner tone="error">{error}</Banner> : null}
        {!order && !error ? <Loading /> : null}
        {order?.delayed ? <Banner>This order is delayed.</Banner> : null}
        <Card>
          <Text style={styles.status}>{statusLabel(order?.status)}</Text>
          <Text>Payment: {statusLabel(order?.payment_status)}</Text>
          <Text>ETA: {order?.estimated_delivery_at ? new Date(order.estimated_delivery_at).toLocaleTimeString() : 'Updating'}</Text>
          <Text>
            Delivering to {order?.address?.line1}, {order?.address?.city}
          </Text>
          <View style={styles.block}>
            <Text style={styles.heading}>Restaurant</Text>
            <Text>{order?.restaurant_name}</Text>
            <Text>{order?.restaurant_address}</Text>
            {order?.restaurant_phone ? (
              <Text style={styles.link} onPress={() => Linking.openURL(`tel:${order.restaurant_phone}`)}>
                {order.restaurant_phone}
              </Text>
            ) : null}
          </View>
          <View style={styles.block}>
            <Text style={styles.heading}>Delivery partner</Text>
            {order?.partner ? (
              <>
                <Text>
                  {order.partner.name} · {order.partner.vehicle_number}
                </Text>
                {order.partner.phone ? (
                  <Text style={styles.link} onPress={() => Linking.openURL(`tel:${order.partner?.phone}`)}>
                    {order.partner.phone}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text>Partner will be assigned after the restaurant marks the order ready.</Text>
            )}
          </View>
          {config?.google_maps_api_key && lat && lng ? (
            <Text style={styles.link} onPress={() => Linking.openURL(`https://maps.google.com/maps?q=${lat},${lng}&z=14`)}>
              Open live map
            </Text>
          ) : (
            <View style={styles.mapFallback}>
              <Text style={styles.heading}>LOCAL/DEV maps fallback</Text>
              <Text>Google Maps key is not configured.</Text>
              <Text>
                Restaurant: {order?.restaurant_lat}, {order?.restaurant_lng}
              </Text>
              <Text>Partner: {moving ? `${lat}, ${lng}` : 'Waiting for the partner to share a live location'}</Text>
            </View>
          )}
        </Card>
        <Card>
          <Text style={styles.heading}>Order timeline</Text>
          {LIFECYCLE.map((step) => {
            const event = order?.timeline.find((item) => item.to_status === step);
            const done = reached.has(step);
            return (
              <View key={step} style={styles.step}>
                <View style={[styles.dot, done ? styles.dotOn : null]} />
                <View>
                  <Text style={done ? styles.heading : styles.muted}>{statusLabel(step)}</Text>
                  {event?.note ? <Text style={styles.muted}>{event.note}</Text> : null}
                </View>
              </View>
            );
          })}
        </Card>
        <Card>
          {order?.items.map((item, index) => (
            <Text key={index}>
              {item.quantity} × {item.name} · {rupees(item.unit_price)}
            </Text>
          ))}
          <Text style={styles.heading}>Total {rupees(order?.total_amount)}</Text>
        </Card>
        <Card>
          <Text style={styles.heading}>Real-time notifications</Text>
          {notes
            .filter((note) => !order?.order_number || note.body.includes(order.order_number))
            .slice(0, 6)
            .map((note) => (
              <Text key={note.id}>
                {note.title}: {note.body}
              </Text>
            ))}
        </Card>
        <View style={styles.actions}>
          {order && !['delivered', 'cancelled', 'rejected', 'picked_up', 'out_for_delivery'].includes(order.status) ? (
            <Button title="Cancel" variant="outline" onPress={cancel} style={{ flex: 1 }} />
          ) : null}
          <Button title="Reorder" onPress={reorder} style={{ flex: 1 }} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  status: { fontSize: 18, fontWeight: '700', textTransform: 'capitalize', color: Colors.text },
  heading: { fontWeight: '700', color: Colors.text, textTransform: 'capitalize' },
  block: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: 10, gap: 4 },
  link: { color: Colors.brand, textDecorationLine: 'underline' },
  mapFallback: { backgroundColor: '#ECFDF5', borderRadius: 12, padding: 12, gap: 4 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#CBD5E1', marginTop: 4 },
  dotOn: { backgroundColor: Colors.brand },
  muted: { color: Colors.muted, textTransform: 'capitalize' },
  actions: { flexDirection: 'row', gap: 8 },
});
