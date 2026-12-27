import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, Modal, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/src/theme';
import { Card, SectionTitle, GradientButton, BadgePill, TabSelector, EmptyState, AsyncView, PageHeader } from '@/src/ui';
import { ErrorBoundary } from '@/src/ErrorBoundary';
import {
  Utensils, Wallet, Plus, ShoppingBag, Clock,
  CheckCircle, Coffee, Sparkles, Check, ChevronRight
} from 'lucide-react-native';
import { useFetch, useMutate } from '@/src/hooks/useFetch';
import { useAuth } from '@/src/providers/AuthContext';
import { getRazorpayOrderId, openRazorpayCheckout, type RazorpayOrderResponse } from '@/src/razorpay';

export default function CanteenScreen() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'menu' | 'orders' | 'wallet'>('menu');
  const [category, setCategory] = useState<string>('All');
  const [cart, setCart] = useState<{ [key: string]: { item: any; count: number } }>({});
  const [topupAmount, setTopupAmount] = useState('');
  const [showTopupModal, setShowTopupModal] = useState(false);

  const { data: menuData, loading: loadingMenu, error: errorMenu, refresh: refreshMenu } = useFetch<{ items: any[] }>('/canteen/menu');
  const { data: walletData, loading: loadingWallet, error: errorWallet, refresh: refreshWallet } = useFetch<{ balance: number; transactions: any[] }>('/canteen/wallet');
  const { data: ordersData, loading: loadingOrders, error: errorOrders, refresh: refreshOrders } = useFetch<{ orders: any[] }>('/canteen/orders');

  const { mutate: placeOrder, loading: ordering } = useMutate('/canteen/order');
  // Two-step top-up (SEC-003): `/wallet/topup` only creates a Razorpay order —
  // the balance is credited by `/wallet/topup/verify` once the signature checks out.
  const { mutate: createTopupOrder, loading: toppingUp } = useMutate('/canteen/wallet/topup');
  const { mutate: verifyTopup } = useMutate('/canteen/wallet/topup/verify');

  const menuItems = menuData?.items || [];
  const balance = walletData?.balance ?? 0;
  const transactions = walletData?.transactions || [];
  const orders = ordersData?.orders || [];

  const categories = ['All', 'Snacks', 'Breakfast', 'Meals', 'Beverages', 'Healthy'];

  const filteredItems = useMemo(() => {
    if (category === 'All') return menuItems;
    return menuItems.filter(i => i.category === category);
  }, [menuItems, category]);

  const cartItems = Object.values(cart);
  const totalCartAmount = cartItems.reduce((sum, c) => sum + c.item.price * c.count, 0);

  const addToCart = (item: any) => {
    setCart(prev => {
      const current = prev[item.id]?.count || 0;
      return {
        ...prev,
        [item.id]: { item, count: current + 1 },
      };
    });
  };

  const removeFromCart = (itemId: string) => {
    setCart(prev => {
      const current = prev[itemId]?.count || 0;
      if (current <= 1) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return {
        ...prev,
        [itemId]: { ...prev[itemId], count: current - 1 },
      };
    });
  };

  const handleCheckout = async () => {
    if (totalCartAmount <= 0) return;
    if (totalCartAmount > balance) {
      return Alert.alert('Insufficient Balance', 'Your wallet balance is lower than total order cost. Please top up.');
    }

    try {
      const formattedItems = cartItems.map(c => ({
        id: c.item.id,
        name: c.item.name,
        price: c.item.price,
        quantity: c.count,
      }));

      await placeOrder({ items: formattedItems, totalAmount: totalCartAmount });
      Alert.alert('Order Placed!', `Your canteen food order has been placed successfully.`);
      setCart({});
      refreshWallet();
      refreshOrders();
      setActiveTab('orders');
    } catch (err: any) {
      Alert.alert('Order Failed', err.message || 'Could not place canteen order.');
    }
  };

  const handleTopup = async () => {
    const amt = Number(topupAmount);
    if (!amt || amt <= 0) return Alert.alert('Error', 'Enter a valid top-up amount.');
    try {
      // Step 1 — create the order (no money moves yet).
      const order = await createTopupOrder({ amount: amt }) as RazorpayOrderResponse;

      // Step 2 — take the payment in Razorpay.
      const payment = await openRazorpayCheckout({
        order,
        name: 'Vishva ERP Canteen Wallet',
        description: `Wallet top-up of ₹${amt}`,
        prefill: { name: user?.name, email: user?.email, contact: user?.phone },
      });

      if (payment.openedExternal) {
        // Payment finished in the external Razorpay page: the backend credits the
        // wallet from the `payment.captured` webhook, so just refresh and close.
        Alert.alert(
          'Razorpay opened',
          'Complete the payment in the secure Razorpay page. Your wallet balance will update after backend confirmation.',
        );
        setTopupAmount('');
        setShowTopupModal(false);
        refreshWallet();
        return;
      }

      // Step 3 — verify the signature; this is what actually credits the wallet.
      await verifyTopup({
        razorpayOrderId: getRazorpayOrderId(order),
        razorpayPaymentId: payment.razorpay_payment_id,
        razorpaySignature: payment.razorpay_signature,
      });

      Alert.alert('Wallet Recharged!', `₹${amt} added to your campus canteen wallet.`);
      setTopupAmount('');
      setShowTopupModal(false);
      refreshWallet();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to recharge wallet.');
    }
  };

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <PageHeader
          title="Campus Canteen"
          tone="dark"
          gradient={[theme.colors.amber600, theme.colors.amber700]}
          testID="back-btn"
          rightAction={<Utensils color={theme.colors.white} size={24} />}
          style={{ borderBottomLeftRadius: 20, borderBottomRightRadius: 20, overflow: 'hidden' }}
        >
          <View style={{ paddingHorizontal: theme.screen.pad(16), paddingBottom: 20 }}>
            {/* Balance Card */}
            <View style={styles.balanceCard}>
              <View>
                <Text style={styles.balanceLabel}>Campus Wallet Balance</Text>
                <Text style={styles.balanceValue}>₹{balance}</Text>
              </View>
              <Pressable style={styles.topupButton} onPress={() => setShowTopupModal(true)} accessibilityLabel="Top Up" accessibilityRole="button">
                <Plus color={theme.colors.amber700} size={16} />
                <Text style={styles.topupButtonText}>Top Up</Text>
              </Pressable>
            </View>

            <TabSelector
              tabs={[
                { key: 'menu', label: 'Menu & Order' },
                { key: 'orders', label: 'My Orders' },
                { key: 'wallet', label: 'Wallet Log' },
              ]}
              activeTab={activeTab}
              onSelect={(tab: any) => setActiveTab(tab)}
            />
          </View>
        </PageHeader>

        <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer}>
          {activeTab === 'menu' ? (
            <View>
              {/* Category Filter */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
                {categories.map(cat => (
                  <Pressable
                    key={cat}
                    style={[styles.catChip, category === cat && styles.catChipActive]}
                    onPress={() => setCategory(cat)}
                   accessibilityLabel={`cat`} accessibilityRole="button">
                    <Text style={[styles.catChipText, category === cat && styles.catChipTextActive]}>
                      {cat}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              {/* Menu List */}
              <SectionTitle title="Available Food Items" icon={Coffee} />
              <AsyncView
                loading={loadingMenu && !menuData}
                error={errorMenu}
                onRetry={refreshMenu}
              >
              {filteredItems.map(item => {
                const inCartCount = cart[item.id]?.count || 0;
                return (
                  <Card key={item.id} style={styles.itemCard}>
                    <View style={styles.itemRow}>
                      <View style={styles.itemInfo}>
                        <Text style={styles.itemName}>{item.name}</Text>
                        <Text style={styles.itemCat}>{item.category}</Text>
                        <Text style={styles.itemPrice}>₹{item.price}</Text>
                      </View>
                      <View style={styles.cartActionRow}>
                        {inCartCount > 0 ? (
                          <View style={styles.qtyControl}>
                            <Pressable style={styles.qtyBtn} onPress={() => removeFromCart(item.id)} accessibilityLabel="-" accessibilityRole="button">
                              <Text style={styles.qtyBtnText}>-</Text>
                            </Pressable>
                            <Text style={styles.qtyVal}>{inCartCount}</Text>
                            <Pressable style={styles.qtyBtn} onPress={() => addToCart(item)} accessibilityLabel="+" accessibilityRole="button">
                              <Text style={styles.qtyBtnText}>+</Text>
                            </Pressable>
                          </View>
                        ) : (
                          <Pressable style={styles.addCartBtn} onPress={() => addToCart(item)} accessibilityLabel="ADD" accessibilityRole="button">
                            <Text style={styles.addCartBtnText}>ADD</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  </Card>
                );
              })}
              </AsyncView>

              {/* Cart Footer Bar */}
              {totalCartAmount > 0 ? (
                <Card style={styles.cartBar}>
                  <View>
                    <Text style={styles.cartItemsCount}>{cartItems.length} items in cart</Text>
                    <Text style={styles.cartTotalAmt}>Total: ₹{totalCartAmount}</Text>
                  </View>
                  <GradientButton
                    title={ordering ? 'Placing...' : 'Pay & Order'}
                    onPress={handleCheckout}
                    disabled={ordering}
                  />
                </Card>
              ) : null}
            </View>
          ) : activeTab === 'orders' ? (
            <View>
              <SectionTitle title="Order History & Live Tokens" icon={ShoppingBag} />
              <AsyncView
                loading={loadingOrders && !ordersData}
                error={errorOrders}
                onRetry={refreshOrders}
                empty={!loadingOrders && !errorOrders && orders.length === 0}
                emptyNode={
                  <EmptyState
                    icon={ShoppingBag}
                    title="No Orders Yet"
                    subtitle="Your canteen food orders will appear here."
                  />
                }
              >
                {orders.map((ord: any) => (
                  <Card key={ord._id || ord.id} style={styles.orderCard}>
                    <View style={styles.orderHeader}>
                      <Text style={styles.tokenText}>Token #{ord.tokenNumber || String(ord._id || ord.id || '').slice(-6) || '—'}</Text>
                      <BadgePill label={String(ord.status || 'pending').toUpperCase()} color={theme.colors.amber600} />
                    </View>
                    <Text style={styles.orderDate}>{new Date(ord.createdAt).toLocaleString()}</Text>
                    <View style={styles.orderDivider} />
                    {Array.isArray(ord.items) && ord.items.map((it: any, idx: number) => (
                      <Text key={idx} style={styles.orderItemRow}>
                        • {it.name} x{it.quantity} (₹{it.price * it.quantity})
                      </Text>
                    ))}
                    <Text style={styles.orderTotal}>Paid: ₹{ord.totalAmount}</Text>
                  </Card>
                ))}
              </AsyncView>
            </View>
          ) : (
            <View>
              <SectionTitle title="Wallet Transactions" icon={Wallet} />
              <AsyncView
                loading={loadingWallet && !walletData}
                error={errorWallet}
                onRetry={refreshWallet}
                empty={!loadingWallet && !errorWallet && transactions.length === 0}
                emptyNode={
                  <Text style={styles.emptyTxText}>No transaction history available.</Text>
                }
              >
                {transactions.map((tx: any) => (
                  <Card key={tx._id || tx.id} style={styles.txCard}>
                    <View style={styles.txRow}>
                      <View>
                        <Text style={styles.txDesc}>{tx.description}</Text>
                        <Text style={styles.txDate}>{new Date(tx.createdAt).toLocaleDateString()}</Text>
                      </View>
                      <Text style={[styles.txAmt, tx.type === 'credit' ? styles.txCredit : styles.txDebit]}>
                        {tx.type === 'credit' ? '+' : '-'}₹{tx.amount}
                      </Text>
                    </View>
                  </Card>
                ))}
              </AsyncView>
            </View>
          )}
        </ScrollView>

        {/* Topup Modal */}
        <Modal visible={showTopupModal} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <Card style={styles.modalContent}>
              <Text style={styles.modalTitle}>Recharge Campus Wallet</Text>
              <Text style={styles.modalSub}>Enter amount to add via Razorpay payment gateway:</Text>

              <TextInput
                style={styles.modalInput}
                placeholder="Enter amount (e.g. 200)"
                keyboardType="numeric"
                value={topupAmount}
                onChangeText={setTopupAmount}
              />

              <View style={styles.modalActions}>
                <Pressable style={styles.cancelBtn} onPress={() => setShowTopupModal(false)} accessibilityLabel="Cancel" accessibilityRole="button">
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </Pressable>
                <GradientButton
                  title={toppingUp ? 'Adding...' : 'Add Funds'}
                  onPress={handleTopup}
                  disabled={toppingUp}
                />
              </View>
            </Card>
          </View>
        </Modal>
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.gray50,
  },
  balanceCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 12,
    padding: theme.screen.pad(14),
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 12,
  },
  balanceLabel: {
    fontSize: 12,
    color: theme.colors.amber100,
  },
  balanceValue: {
    fontSize: 24,
    fontWeight: '800',
    color: theme.colors.white,
  },
  topupButton: {
    backgroundColor: theme.colors.white,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 8,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  topupButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.amber700,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: theme.screen.pad(16),
  },
  catScroll: {
    marginBottom: 14,
  },
  catChip: {
    backgroundColor: theme.colors.gray200,
    paddingHorizontal: theme.screen.pad(14),
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
  },
  catChipActive: {
    backgroundColor: theme.colors.amber600,
  },
  catChipText: {
    fontSize: 13,
    color: theme.colors.gray700,
    fontWeight: '500',
  },
  catChipTextActive: {
    color: theme.colors.white,
    fontWeight: '700',
  },
  itemCard: {
    marginBottom: 10,
    padding: theme.screen.pad(12),
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemInfo: {
    flex: 1,
  },
  itemName: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.gray900,
  },
  itemCat: {
    fontSize: 12,
    color: theme.colors.gray500,
    marginTop: 2,
  },
  itemPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.amber600,
    marginTop: 4,
  },
  cartActionRow: {},
  addCartBtn: {
    backgroundColor: theme.colors.amber100,
    borderWidth: 1,
    borderColor: theme.colors.amber600,
    paddingHorizontal: theme.screen.pad(16),
    paddingVertical: 6,
    borderRadius: 6,
  },
  addCartBtnText: {
    color: theme.colors.amber700,
    fontWeight: '700',
    fontSize: 12,
  },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.amber600,
    borderRadius: 6,
  },
  qtyBtn: {
    paddingHorizontal: theme.screen.pad(10),
    paddingVertical: 4,
  },
  qtyBtnText: {
    color: theme.colors.white,
    fontWeight: '700',
    fontSize: 16,
  },
  qtyVal: {
    color: theme.colors.white,
    fontWeight: '700',
    paddingHorizontal: theme.screen.pad(8),
  },
  cartBar: {
    marginTop: 16,
    padding: theme.screen.pad(14),
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.colors.amber50,
    borderColor: theme.colors.amber300,
    borderWidth: 1,
  },
  cartItemsCount: {
    fontSize: 12,
    color: theme.colors.amber800,
  },
  cartTotalAmt: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.amber700,
  },
  orderCard: {
    marginBottom: 12,
    padding: theme.screen.pad(14),
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tokenText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.gray900,
  },
  orderDate: {
    fontSize: 12,
    color: theme.colors.gray500,
    marginTop: 2,
  },
  orderDivider: {
    height: 1,
    backgroundColor: theme.colors.gray200,
    marginVertical: 10,
  },
  orderItemRow: {
    fontSize: 13,
    color: theme.colors.gray700,
    marginBottom: 4,
  },
  orderTotal: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.amber600,
    marginTop: 8,
  },
  emptyTxText: {
    textAlign: 'center',
    color: theme.colors.gray500,
    marginVertical: 20,
  },
  txCard: {
    marginBottom: 8,
    padding: theme.screen.pad(12),
  },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  txDesc: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.gray900,
  },
  txDate: {
    fontSize: 11,
    color: theme.colors.gray500,
    marginTop: 2,
  },
  txAmt: {
    fontSize: 16,
    fontWeight: '700',
  },
  txCredit: {
    color: theme.colors.success,
  },
  txDebit: {
    color: theme.colors.error,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: theme.screen.pad(20),
  },
  modalContent: {
    padding: theme.screen.pad(20),
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.gray900,
  },
  modalSub: {
    fontSize: 13,
    color: theme.colors.gray500,
    marginVertical: 8,
  },
  modalInput: {
    backgroundColor: theme.colors.gray100,
    borderRadius: 8,
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 10,
    fontSize: 16,
    marginVertical: 12,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  cancelBtn: {
    paddingHorizontal: theme.screen.pad(12),
    paddingVertical: 8,
  },
  cancelBtnText: {
    color: theme.colors.gray500,
    fontWeight: '600',
  },
});
