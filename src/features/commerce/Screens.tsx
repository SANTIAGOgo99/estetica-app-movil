import { ActivityIndicator, Text, View } from "react-native";
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import {
  Body,
  Button,
  Card,
  Empty,
  Page,
  Row,
  TextAction,
  money,
  s,
} from "../../components/ui";
import { useFlow } from "../interfaces/Flow";
import { ItemImage } from "../catalog/Screens";
import { cartTotal } from '../../domain/commerce/cart';
import { ProductCheckout } from './Checkout';
import { useAuth } from '../auth/AuthProvider';
import { useRemote } from '../api/useRemote';
import { decodePayments } from './payments';
import { PaymentCard } from './PaymentViews';
export function CartScreen() {
  const flow = useFlow();
  const refresh = useRef(flow.refreshCart);
  useEffect(() => { refresh.current = flow.refreshCart; }, [flow.refreshCart]);
  useFocusEffect(useCallback(() => { refresh.current(); }, []));
  const total = cartTotal(flow.cart);
  return (
    <Page
      title="Tu carrito"
      screen="cart"
      subtitle="Tus favoritos, listos para ti."
      back="products"
      footer={
        <Button
          label="Continuar compra"
          disabled={!flow.cart.length || flow.cartBusy || flow.cartPending || !!flow.cartError || flow.cart.some(line => line.quantity > (line.item.stock ?? 0))}
          onPress={() => flow.go("checkout")}
        />
      }
    >
      {flow.cartBusy && <ActivityIndicator accessibilityLabel="Sincronizando carrito" />}
      {!!flow.cartError && <Text accessibilityRole="alert" style={s.error}>{flow.cartError}</Text>}
      <Button label="Actualizar carrito" secondary disabled={flow.cartBusy} onPress={flow.refreshCart} />
      {flow.cartPending && <><Body>Hay un cambio pendiente de confirmar. Reintenta para consultar el resultado sin duplicarlo.</Body><Button label="Revisar carrito del servidor" secondary disabled={flow.cartBusy} onPress={flow.reviewCart} /></>}
      <View style={{ gap: 14 }}>
        {flow.cart.map((line) => (
          <Card key={line.item.id}>
            <View style={{ flexDirection: "row", gap: 14 }}>
              <ItemImage item={line.item} />
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={s.subheading}>{line.item.name}</Text>
                <Body>{money(line.item.price)}</Body>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <Button
                    label="−"
                    secondary
                    disabled={flow.cartBusy || flow.cartPending}
                    onPress={() =>
                      flow.quantity(line.item.id, line.quantity - 1)
                    }
                  />
                  <Text testID={'cart-quantity-' + line.item.id} style={s.label}>{line.quantity}</Text>
                  <Button
                    label="+"
                    secondary
                    disabled={flow.cartBusy || flow.cartPending || line.quantity >= (line.item.stock ?? 0)}
                    onPress={() =>
                      flow.quantity(line.item.id, line.quantity + 1)
                    }
                  />
                </View>
              </View>
            </View>
            {line.quantity > (line.item.stock ?? 0) && <Body>La existencia cambió. Reduce la cantidad antes de comprar.</Body>}
            <TextAction
              label={"Quitar " + line.item.name}
              onPress={() => flow.quantity(line.item.id, 0)}
            />
          </Card>
        ))}
      </View>
      {!flow.cart.length && (
        <Empty
          title="Tu carrito está vacío"
          description="Explora nuestros productos para encontrar tu próximo favorito."
          icon="shopping-bag"
        />
      )}
      <Card>
        <Text style={s.subheading}>Resumen de compra</Text>
        <Row label="Subtotal" value={money(total)} />
        <Row label="Entrega" value="Por confirmar" />
        <Row label="Total de productos" value={money(total)} />
      </Card>
      <Body muted>
        Tu carrito se guarda en tu cuenta y se consulta también desde la web.
        Los precios y existencias se actualizan desde el servidor.
      </Body>
      <TextAction
        label="Seguir explorando"
        onPress={() => flow.go("products")}
      />
    </Page>
  );
}
export function CheckoutScreen() {
  const flow = useFlow();
  const total = cartTotal(flow.cart);
  return (
    <Page
      title="Tu selección"
      subtitle="Revisa los productos que te interesan."
      back="cart"
    >
      <Card>
        <Text style={s.subheading}>Resumen</Text>
        {flow.cart.map((line) => (
          <Row
            key={line.item.id}
            label={line.quantity + " × " + line.item.name}
            value={money(line.item.price * line.quantity)}
          />
        ))}
        <Row label="Total de productos" value={money(total)} />
      </Card>
      <ProductCheckout />
      <Button label="Volver al carrito" onPress={() => flow.go("cart")} />
      <TextAction
        label="Continuar viendo productos"
        onPress={() => flow.go("products")}
      />
    </Page>
  );
}
export function OrderConfirmedScreen() {
  const flow = useFlow();
  return (
    <Page title="Mis compras" back="cart">
      <Body>Consulta tus pagos y pedidos para conocer el estado confirmado por el servidor.</Body>
      <Button label="Consultar mis pagos y pedidos" onPress={() => flow.go('orders')} />
      <Button label="Ver mi carrito" onPress={() => flow.go("cart")} />
    </Page>
  );
}
export function OrdersScreen() {
  const flow = useFlow();
  const { token } = useAuth();
  const orders = useRemote(token ? '/payments/my' : null, token, decodePayments);
  return (
    <Page title="Mis pagos y pedidos" back="profile">
      <Button label="Actualizar pagos y pedidos" secondary onPress={orders.refresh} />
      {orders.loading && <ActivityIndicator accessibilityLabel="Consultando pagos y pedidos" />}
      {!!orders.error && <Text accessibilityRole="alert" style={s.error}>{orders.error}</Text>}
      {orders.data?.map(payment => <PaymentCard key={payment.id} payment={payment} refresh={orders.refresh} />)}
      {orders.data?.length === 0 && <Empty title="Sin pagos ni pedidos" description="Aquí aparecerán los pagos de tu cuenta, incluidos los que realices desde el sitio web." icon="shopping-bag" />}
      <Button label="Ver productos" onPress={() => flow.go("products")} />
    </Page>
  );
}
