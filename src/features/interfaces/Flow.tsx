import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useLayoutEffect,
  type PropsWithChildren,
} from "react";
import { router, type Href } from "expo-router";
import { useAuth } from "../auth/AuthProvider";
import { accessReason, needsSession, routePath } from "./access";
import type { Item } from '../../domain/catalog/Item';
import { type CartLine } from '../../domain/commerce/cart';
import { useSharedCart } from '../commerce/useSharedCart';
export type { Item } from '../../domain/catalog/Item';
export type { CartLine } from '../../domain/commerce/cart';
export type Screen =
  | "welcome"
  | "sign-in"
  | "register"
  | "privacy"
  | "home"
  | "services"
  | "service-detail"
  | "booking"
  | "booking-confirmed"
  | "products"
  | "product-detail"
  | "cart"
  | "checkout"
  | "order-confirmed"
  | "appointments"
  | "orders"
  | "profile"
  | "account-settings";
export type Booking = {
  id: number;
  service: Item;
  date: string;
  time: string;
  status: string;
  total: number;
  deposit: number;
  stylistName?: string;
};
type Pending = { screen: Screen; reason: string; id?: number };
type Flow = {
  go: (screen: Screen) => void;
  requireSession: (screen: Screen) => boolean;
  pending: Pending | null;
  service: Item | null;
  selectService: (item: Item) => void;
  product: Item | null;
  selectProduct: (item: Item) => void;
  cart: CartLine[];
  add: (item: Item, quantity: number) => Promise<boolean>;
  quantity: (id: number, value: number) => Promise<boolean>;
  cartBusy: boolean;
  cartPending: boolean;
  cartError: string | null;
  refreshCart: () => void;
  reviewCart: () => void;
  booking: Booking | null;
  setBooking: (value: Booking | null) => void;
};
const Context = createContext<Flow | null>(null);
export function FlowProvider({ children }: PropsWithChildren) {
  const { token } = useAuth();
  const currentToken = useRef(token);
  useLayoutEffect(() => { currentToken.current = token; }, [token]);
  const [service, selectService] = useState<Item | null>(null);
  const [product, selectProduct] = useState<Item | null>(null);
  const sharedCart = useSharedCart(token);
  const cart = sharedCart.lines;
  const [booking, setBooking] = useState<Booking | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [sessionToken, setSessionToken] = useState(token);
  if (sessionToken !== token) {
    setSessionToken(token);
    setBooking(null);
    if (!token) setPending(null);
  }
  useEffect(() => {
    if (token && pending) {
      router.replace(routePath(pending.screen, pending.id) as Href);
    }
  }, [token, pending]);
  function requireSession(screen: Screen) {
    if (token) return true;
    setPending({
      screen,
      reason: accessReason(screen),
      id:
        screen === "booking" || screen === "service-detail"
          ? service?.id
          : screen === "product-detail"
            ? product?.id
            : undefined,
    });
    router.push("/sign-in");
    return false;
  }
  function go(screen: Screen) {
    if (needsSession(screen) && !requireSession(screen)) return;
    if (!token && (screen === "home" || screen === "welcome")) setPending(null);
    router.push(
      routePath(
        screen,
        screen === "booking" || screen === "service-detail"
          ? service?.id
          : screen === "product-detail"
            ? product?.id
            : undefined,
      ) as Href,
    );
  }
  async function add(item: Item, amount: number) {
    if (!requireSession("product-detail")) return false;
    const stock = item.stock ?? 0;
    if (stock <= 0 || !Number.isInteger(amount) || amount < 1) return false;
    if (amount > stock) return false;
    return await sharedCart.session?.change('add', item.id, amount) ?? false;
  }
  async function quantity(id: number, value: number) {
    if (!token || !Number.isInteger(value) || value < 0) return false;
    return await sharedCart.session?.change(value === 0 ? 'remove' : 'set', id, value || undefined) ?? false;
  }
  return (
    <Context.Provider
      value={{
        go,
        requireSession,
        pending: token ? null : pending,
        service,
        selectService,
        product,
        selectProduct,
        cart,
        cartBusy: sharedCart.busy,
        cartPending: sharedCart.pending,
        cartError: sharedCart.error,
        refreshCart: () => { void sharedCart.session?.refresh(); },
        reviewCart: () => { void sharedCart.session?.discardPending().catch(() => undefined); },
        add,
        quantity,
        booking,
        setBooking: value => { if (currentToken.current === token) setBooking(value); },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useFlow() {
  const value = useContext(Context);
  if (!value) throw Error("Falta el contexto de la aplicación.");
  return value;
}
