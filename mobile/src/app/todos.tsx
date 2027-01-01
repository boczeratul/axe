import { ago } from "@axe-os/client-core";
import { router } from "expo-router";
import { FlatList, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { back } from "../back";
import { useNow, useSignedIn } from "../hooks";
import { GUTTER, useTheme } from "../theme";
import { Tile } from "../threads";
import { Header, Soft } from "../ui/parts";
import { T } from "../ui/text";
import { useTodos } from "../useTodos";

export default function Todos() {
  const inbox = useTodos();
  const now = useNow();
  const theme = useTheme();
  if (!useSignedIn(back) || !inbox) return null;
  const { count, rows, missing, loading, empty, refresh } = inbox;
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <Header title="待辦事項" subtitle={`${count} waiting`} onBack={back} />
      <FlatList data={rows} keyExtractor={(row) => row.key} onRefresh={refresh} refreshing={loading}
        contentContainerStyle={{ paddingHorizontal: GUTTER, paddingBottom: 24, alignSelf: "center", width: "100%", maxWidth: 720 }}
        ListHeaderComponent={missing.length ? <View style={{ gap: 10, paddingVertical: 12 }}>
          <T size="sub" color="statusDanger">Couldn’t load {missing.join(", ")}. Some questions may be missing.</T>
          <Soft label="Retry" onPress={refresh} />
        </View> : undefined}
        ListEmptyComponent={empty ? <T color="textTertiary" style={{ textAlign: "center", padding: 32 }}>No questions waiting</T> : undefined}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" testID={"todo-" + item.key}
            onPress={() => router.push({ pathname: "/question", params: { item: item.key } })}
            style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1, flexDirection: "row", gap: 12, paddingVertical: 16,
              borderBottomWidth: 0.5, borderColor: theme.borderColor })}>
            <Tile name={item.bot} working={false} />
            <View style={{ flex: 1, gap: 5 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <T size="row" weight="600" style={{ flex: 1 }}>{item.bot}</T>
                <T size="sub" color="textTertiary">{ago(item.at, now)}</T>
              </View>
              <T numberOfLines={4}>{item.question}</T>
              <T size="sub" color="textSecondary" numberOfLines={2}>{[item.kind, item.title, item.telegram && "Telegram"].filter(Boolean).join(" · ")}</T>
            </View>
          </Pressable>
        )} />
    </SafeAreaView>
  );
}
