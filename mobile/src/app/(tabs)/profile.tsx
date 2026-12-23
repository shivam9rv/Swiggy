import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CustomerHeader } from '@/components/header';
import { Banner, Button, Card, Field, Loading, Screen, Title } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { staffRole, useAuth } from '@/lib/auth';
import { rupees } from '@/lib/format';
import type { Address, OrderSummary } from '@/lib/types';
import { useRemote } from '@/lib/use-remote';

type ProfilePayload = {
  profile: { full_name: string; email?: string; phone?: string; reward_points: number; referral_code?: string };
  addresses: Address[];
  orders: OrderSummary[];
  payments: { id: string; amount: string; status: string; method: string }[];
  coupons: { code: string; description?: string }[];
  tickets: { id: string; subject: string; status: string; messages?: { body: string }[] }[];
  wishlist: { restaurants: { id: string; name: string }[]; food_items: { id: string; name: string }[] };
  notifications: { id: string; title: string; body: string }[];
};

export default function ProfileScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('Order issue');
  const [body, setBody] = useState('');
  const [addr, setAddr] = useState({ line1: '', city: 'Ahmedabad', pincode: '380009', lat: '23.0225', lng: '72.5714' });
  const [review, setReview] = useState({ order_id: '', rating: '5', comment: '' });
  const load = useCallback(async (): Promise<ProfilePayload> => {
    const [profile, addresses, orders, payments, coupons, tickets, wishlist, notifications] = await Promise.all([
      api<ProfilePayload['profile']>('/me/profile'),
      api<Address[]>('/addresses'),
      api<OrderSummary[]>('/orders'),
      api<ProfilePayload['payments']>('/payments/history'),
      api<ProfilePayload['coupons']>('/coupons'),
      api<ProfilePayload['tickets']>('/tickets'),
      api<ProfilePayload['wishlist']>('/wishlist'),
      api<ProfilePayload['notifications']>('/notifications'),
    ]);
    return { profile, addresses, orders, payments, coupons, tickets, wishlist, notifications };
  }, []);
  const customer = Boolean(user?.roles.includes('customer'));
  const { data, error, loading, reload } = useRemote(load, customer);
  const profile = data?.profile || null;
  const addresses = data?.addresses || [];
  const orders = data?.orders || [];
  const payments = data?.payments || [];
  const coupons = data?.coupons || [];
  const tickets = data?.tickets || [];
  const wishlist = data?.wishlist || null;
  const notifications = data?.notifications || [];

  if (!user) {
    return (
      <Screen>
        <CustomerHeader />
        <View style={styles.content}>
          <Title>Profile</Title>
          <Banner>Login to manage your PlateRoute account.</Banner>
          <Button title="Login" onPress={() => router.push('/login')} />
        </View>
      </Screen>
    );
  }

  const role = staffRole(user);
  if (role) {
    return (
      <Screen>
        <CustomerHeader />
        <View style={styles.content}>
          <Title>Profile</Title>
          <Banner>
            Signed in as {user.full_name}. Restaurant, delivery, and admin dashboards stay on the PlateRoute website.
          </Banner>
          <Button title="Logout" variant="outline" onPress={() => logout()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <CustomerHeader />
      <ScrollView contentContainerStyle={styles.content}>
        <Title>Profile</Title>
        {loading ? <Loading /> : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Card>
          <Text>{profile?.full_name}</Text>
          <Text>{profile?.email}</Text>
          <Text>{profile?.phone}</Text>
          <Text>Rewards: {profile?.reward_points}</Text>
          <Text>Referral: {profile?.referral_code}</Text>
          <Field placeholder="Full name" value={name} onChangeText={setName} />
          <Field placeholder="Phone" value={phone} onChangeText={setPhone} />
          <Button
            title="Save"
            onPress={() =>
              api('/me/profile', {
                method: 'PATCH',
                body: JSON.stringify({ full_name: name || profile?.full_name, phone: phone || profile?.phone }),
              })
                .then(() => reload())
                .catch((err) => Alert.alert('Profile', err.message))
            }
          />
        </Card>
        <Card>
          <Text style={styles.heading}>Saved addresses</Text>
          {addresses.map((address) => (
            <View key={address.id} style={styles.between}>
              <Text style={{ flex: 1 }}>
                {address.label}: {address.line1}, {address.city}
              </Text>
              <Button title="Delete" variant="outline" onPress={() => api(`/addresses/${address.id}`, { method: 'DELETE' }).then(reload)} />
            </View>
          ))}
          <Field placeholder="Line 1" value={addr.line1} onChangeText={(line1) => setAddr({ ...addr, line1 })} />
          <Field placeholder="City" value={addr.city} onChangeText={(city) => setAddr({ ...addr, city })} />
          <Button
            title="Add address"
            onPress={() =>
              api('/addresses', {
                method: 'POST',
                body: JSON.stringify({ ...addr, label: 'Other', lat: Number(addr.lat), lng: Number(addr.lng) }),
              }).then(reload)
            }
          />
        </Card>
        <View style={styles.row}>
          <Button title="Order history" variant="outline" onPress={() => router.push('/orders')} />
          <Button title="Cart" variant="outline" onPress={() => router.push('/cart')} />
        </View>
        <Card>
          <Text style={styles.heading}>Reviews and ratings</Text>
          {orders
            .filter((order) => order.status === 'delivered')
            .map((order) => (
              <Button
                key={order.id}
                title={review.order_id === order.id ? `Selected ${order.order_number}` : order.order_number}
                variant={review.order_id === order.id ? 'primary' : 'outline'}
                onPress={() => setReview({ ...review, order_id: order.id })}
              />
            ))}
          <Field value={review.rating} onChangeText={(rating) => setReview({ ...review, rating })} placeholder="Rating 1-5" />
          <Field value={review.comment} onChangeText={(comment) => setReview({ ...review, comment })} placeholder="Comment" />
          <Button
            title="Submit review"
            onPress={() =>
              api('/reviews', {
                method: 'POST',
                body: JSON.stringify({ order_id: review.order_id, rating: Number(review.rating), comment: review.comment }),
              })
                .then(() => Alert.alert('Review', 'Review submitted'))
                .catch((err) => Alert.alert('Review', err.message))
            }
          />
        </Card>
        <Card>
          <Text style={styles.heading}>Favourites</Text>
          <Text>Restaurants: {wishlist?.restaurants.map((r) => r.name).join(', ') || 'None yet'}</Text>
          <Text>Dishes: {wishlist?.food_items.map((f) => f.name).join(', ') || 'None yet'}</Text>
        </Card>
        <Card>
          <Text style={styles.heading}>Payment history</Text>
          {payments.map((payment) => (
            <Text key={payment.id}>
              {payment.method} · {rupees(payment.amount)} · {payment.status.replaceAll('_', ' ')}
            </Text>
          ))}
        </Card>
        <Card>
          <Text style={styles.heading}>Coupons and rewards</Text>
          {coupons.map((coupon) => (
            <Text key={coupon.code}>
              {coupon.code} — {coupon.description}
            </Text>
          ))}
        </Card>
        <Card>
          <Text style={styles.heading}>Notifications</Text>
          {notifications.map((note) => (
            <Text key={note.id}>
              {note.title}: {note.body}
            </Text>
          ))}
        </Card>
        <Card>
          <Text style={styles.heading}>Support tickets</Text>
          {tickets.map((ticket) => (
            <View key={ticket.id}>
              <Text>
                {ticket.subject} · {ticket.status}
              </Text>
              {ticket.messages?.map((message, index) => (
                <Text key={index} style={styles.muted}>
                  {message.body}
                </Text>
              ))}
            </View>
          ))}
          <Field value={subject} onChangeText={setSubject} />
          <Field value={body} onChangeText={setBody} placeholder="Describe the issue" />
          <Button
            title="Submit ticket"
            onPress={() =>
              api('/tickets', { method: 'POST', body: JSON.stringify({ subject, body }) }).then(() => {
                setBody('');
                reload();
              })
            }
          />
        </Card>
        <Button title="Logout" variant="outline" onPress={() => logout()} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  heading: { fontWeight: '700', color: Colors.text, fontSize: 16 },
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  muted: { color: Colors.muted },
});
