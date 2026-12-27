import { useSafeAreaInsets } from "react-native-safe-area-context";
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

import { dark, light, metrics as m } from "./tokens";
export const useColors = () => (useColorScheme() === "dark" ? dark : light);
export const touch = m.touch;
export const columnSize = 48;
export const inputSize = m.textBody;
export const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center" },
  title: { fontWeight: "600", fontSize: m.textBody },
  small: { fontSize: m.textCaption },
  field: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: m.radiusSm,
    paddingHorizontal: m.space12px,
    paddingVertical: 12,
    fontSize: inputSize,
    minHeight: touch,
  },
  pill: {
    minWidth: touch,
    maxWidth: "100%",
    minHeight: touch,
    justifyContent: "center",
    paddingHorizontal: m.space12px,
    paddingVertical: m.space1,
    borderRadius: m.radiusSm,
    alignSelf: "flex-start",
  },
});
export function Label({ style, ...props }: TextProps) {
  const c = useColors();
  return <Text {...props} style={[{ color: c.ink, fontSize: m.textBody }, style]} />;
}
export function Hint({ style, ...props }: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.small, { color: c.sub }, style]} />;
}
export function Bar({ children, style, leftInset = m.space1 }: ViewProps & { leftInset?: number }) {
  const { left, right } = useSafeAreaInsets();
  const c = useColors();
  return (
    <View
      style={[
        styles.row,
        {
          minHeight: m.barHeight,
          // Extend the background and rule while keeping controls inside the pane's safe area.
          marginLeft: -left,
          marginRight: -right,
          paddingLeft: left + leftInset,
          paddingRight: right + m.space1,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: c.line,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

function ThreadsIcon({ color }: { color: string }) {
  return (
    <View
      style={{
        width: 18,
        height: 18,
        borderWidth: 4 / 3,
        borderRadius: 3.5,
        borderColor: color,
        justifyContent: "center",
        alignItems: "center",
        gap: 8 / 3,
      }}
    >
      {[0, 1].map((row) => (
        <View key={row} style={{ flexDirection: "row", alignItems: "center", gap: 5 / 3 }}>
          <View style={{ width: 7 / 3, height: 7 / 3, borderRadius: 2, backgroundColor: color }} />
          <View style={{ width: 7, height: 4 / 3, borderRadius: 1, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

export function Icon({
  name,
  label,
  onPress,
  color,
  badge,
  columnSelected,
  disabled = false,
  id,
}: {
  name: SFSymbol | "threads";
  label: string;
  onPress: () => void;
  color?: string;
  badge?: string;
  columnSelected?: boolean;
  disabled?: boolean;
  id?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={columnSelected === undefined ? undefined : { selected: columnSelected }}
      testID={id ?? label}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: columnSelected === undefined ? touch : columnSize,
        height: columnSelected === undefined ? touch : columnSize,
        ...(columnSelected !== undefined && {
          borderRadius: columnSize / 2,
          backgroundColor: columnSelected ? c.ink : c.selected,
        }),
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.35 : pressed ? 0.5 : 1,
      })}
    >
      {name === "threads" ? (
        <ThreadsIcon color={color ?? c.ink} />
      ) : (
        <SymbolView
          name={name}
          tintColor={color ?? c.ink}
          size={name === "arrow.up.circle.fill" ? m.sendIcon : m.canvasActionIcon}
        />
      )}
      {badge && columnSelected !== undefined ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 3,
            right: 3,
            width: 10,
            height: 10,
            borderRadius: 5,
            backgroundColor: c.info,
          }}
        />
      ) : (
        badge && (
          // Grow toward the bar's trailing inset, keeping the list rows clear.
          <View
            pointerEvents="none"
            style={{ position: "absolute", bottom: 27, left: 22, right: -6, alignItems: "flex-start" }}
          >
            <Label
              accessible={false}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.3}
              numberOfLines={1}
              style={{
                minWidth: 16,
                paddingHorizontal: 2,
                textAlign: "center",
                fontSize: 12,
                lineHeight: 16,
                fontWeight: "600",
                color: c.info,
                backgroundColor: c.tint,
                borderRadius: 12,
                overflow: "hidden",
              }}
            >
              {badge}
            </Label>
          </View>
        )
      )}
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
