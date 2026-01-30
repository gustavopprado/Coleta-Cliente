import { DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import "react-native-reanimated";

export const unstable_settings = {
  anchor: "(tabs)",
};

const APP_THEME = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: "#D8D9DB",
    card: "#D8D9DB",
    text: "#000000",
    primary: "#7BC258",
    border: "#BFC0C2",
    notification: "#7BC258",
  },
};

export default function RootLayout() {
  return (
    <ThemeProvider value={APP_THEME}>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="modal"
          options={{ presentation: "modal", title: "Modal" }}
        />
      </Stack>

      {/* Força status bar legível no tema claro */}
      <StatusBar style="dark" />
    </ThemeProvider>
  );
}
