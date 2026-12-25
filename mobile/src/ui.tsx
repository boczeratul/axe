import {
  ActionSheetIOS,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
  type TextProps,
  type ViewProps,
} from "react-native";
import { SymbolView, type SFSymbol } from "expo-symbols";

// Quiet surfaces, in the same order as brand-tokens.css and desktop-tokens.css.
export const useColors = () =>
  useColorScheme() === "dark"
    ? {
        bg: "#090a0b",
        nav: "#141414",
        bot: "#1b1b1b",
        own: "#303030",
        ink: "#f5f6f8",
        sub: "#a6a8af",
        line: "#333538",
        accent: "#75d6c1",
        tint: "#1b3530",
        danger: "#ff948d",
      }
    : {
        bg: "#ffffff",
        nav: "#f8f8f8",
        bot: "#f4f4f4",
        own: "#e8e8e8",
        ink: "#161719",
        sub: "#666a71",
        line: "#dedfe1",
        accent: "#007565",
        tint: "#e4f1ee",
        danger: "#ba342c",
      };
export const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center" },
  title: { fontWeight: "600", fontSize: 17 },
  small: { fontSize: 13 },
  field: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 17,
    minHeight: 46,
  },
  pill: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, alignSelf: "flex-start" },
});
export function Label({ style, ...props }: TextProps) {
  const c = useColors();
  return <Text {...props} style={[{ color: c.ink, fontSize: 16 }, style]} />;
}
export function Hint({ style, ...props }: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.small, { color: c.sub }, style]} />;
}
export function Bar({ children, style }: ViewProps) {
  const c = useColors();
  return (
    <View
      style={[
        styles.row,
        { minHeight: 55, paddingHorizontal: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line },
        style,
      ]}
    >
      {children}
    </View>
  );
}
export function Icon({
  name,
  label,
  onPress,
  color,
  disabled = false,
  id,
}: {
  name: SFSymbol;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  id?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      testID={id ?? label}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.35 : pressed ? 0.5 : 1,
      })}
    >
      <SymbolView name={name} tintColor={color ?? c.ink} size={name === "arrow.up.circle.fill" ? 30 : 20} />
    </Pressable>
  );
}
export function actionSheet(items: Record<string, () => void>, destructive?: string) {
  const names = Object.keys(items);
  ActionSheetIOS.showActionSheetWithOptions(
    {
      options: [...names, "Cancel"],
      cancelButtonIndex: names.length,
      destructiveButtonIndex: destructive ? names.indexOf(destructive) : undefined,
    },
    (i) => items[names[i]]?.(),
  );
}
export const problem = (message: string) => Alert.alert("Axe", message);
