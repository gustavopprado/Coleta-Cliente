import React, { useEffect, useMemo, useState } from "react";
import {
  SafeAreaView,
  View,ghi
  Text,
  TextInput,
  Alert,
  ActivityIndicator,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Image,
} from "react-native";
import { Picker } from "@react-native-picker/picker";
import { supabase } from "@/src/lib/supabase";

import LogoFGV from "@/assets/images/logo-fgv.png";

const COLORS = {
  bg: "#D8D9DB",
  primary: "#7BC258",
  text: "#000000",
  muted: "#5A5A5A",
  card: "#FFFFFF",
  border: "#BFC0C2",
};

const STATES = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG",
  "PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
];

const CLIENT_TYPES = ["Marceneiro", "Industria", "Cliente", "Outro"] as const;
type ClientType = (typeof CLIENT_TYPES)[number];

type NamedRow = { id: number; name: string; active?: boolean };

function isEmail(value: string) {
  return /\S+@\S+\.\S+/.test(value);
}

export default function HomeScreen() {
  const [session, setSession] = useState<any>(null);

  // Login
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loadingLogin, setLoadingLogin] = useState(false);

  // Form
  const [clientName, setClientName] = useState("");
  const [contact, setContact] = useState("");

  const [stateCode, setStateCode] = useState("PR");
  const [cityName, setCityName] = useState("");
  const [cities, setCities] = useState<string[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);

  const [categories, setCategories] = useState<{ id: number; name: string }[]>([]);
  const [novelties, setNovelties] = useState<{ id: number; name: string }[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [selectedNovelties, setSelectedNovelties] = useState<Set<number>>(new Set());

  // ✅ NOVOS CAMPOS
  const [clientType, setClientType] = useState<ClientType>("Marceneiro");
  const [clientTypeOther, setClientTypeOther] = useState("");

  const [isFgvClient, setIsFgvClient] = useState<"Nao" | "Sim">("Nao");
  const [representatives, setRepresentatives] = useState<NamedRow[]>([]);
  const [representativeId, setRepresentativeId] = useState<number | null>(null);

  const [saving, setSaving] = useState(false);

  const keyboardType = useMemo(() => {
    if (!contact) return "default";
    return isEmail(contact) ? "email-address" : "default";
  }, [contact]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event: any, newSession: any) =>
      setSession(newSession)
    );
    return () => sub.subscription.unsubscribe();
  }, []);

  async function signIn() {
    const email = loginEmail.trim().toLowerCase();
    const password = loginPass;

    if (!email) return Alert.alert("Validação", "Digite seu email.");
    if (!password) return Alert.alert("Validação", "Digite sua senha.");

    try {
      setLoadingLogin(true);
      const { error }: any = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (e: any) {
      Alert.alert("Erro no login", e.message);
    } finally {
      setLoadingLogin(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  async function loadCategoriesNoveltiesReps() {
    const [c1, n1, r1] = await Promise.all([
      supabase.from("categories").select("id,name").order("name"),
      supabase.from("novelties").select("id,name").order("name"),
      supabase.from("representatives").select("id,name,active").order("name"),
    ]);

    if (c1.error) Alert.alert("Erro", c1.error.message);
    if (n1.error) Alert.alert("Erro", n1.error.message);
    if (r1.error) Alert.alert("Erro", r1.error.message);

    const cats = c1.data ?? [];
    const novs = n1.data ?? [];
    const reps = ((r1.data ?? []) as NamedRow[]).filter((r) => r.active !== false);

    setCategories(cats);
    setNovelties(novs);
    setRepresentatives(reps);

    if (cats.length > 0) setCategoryId(cats[0].id);
    if (reps.length > 0) setRepresentativeId(reps[0].id);
  }

  async function loadCities(uf: string) {
    try {
      setLoadingCities(true);
      const res = await fetch(
        `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`
      );
      const data = await res.json();
      const names = (data ?? [])
        .map((c: any) => c.nome)
        .sort((a: string, b: string) => a.localeCompare(b));
      setCities(names);
      setCityName(names[0] ?? "");
    } catch {
      Alert.alert("Erro", "Não foi possível carregar as cidades.");
      setCities([]);
      setCityName("");
    } finally {
      setLoadingCities(false);
    }
  }

  useEffect(() => {
    if (!session) return;
    loadCategoriesNoveltiesReps();
  }, [session]);

  useEffect(() => {
    if (!session) return;
    loadCities(stateCode);
  }, [stateCode, session]);

  // Se mudar para "Não", limpa representante
  useEffect(() => {
    if (isFgvClient === "Nao") setRepresentativeId(null);
    if (isFgvClient === "Sim" && representatives.length > 0 && representativeId == null) {
      setRepresentativeId(representatives[0].id);
    }
  }, [isFgvClient, representatives]);

  function toggleNovelty(id: number) {
    setSelectedNovelties((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function saveLead() {
    if (!clientName.trim()) return Alert.alert("Validação", "Informe o nome do cliente.");
    if (!contact.trim()) return Alert.alert("Validação", "Informe um contato (email ou WhatsApp).");
    if (!stateCode) return Alert.alert("Validação", "Selecione um estado.");
    if (!cityName) return Alert.alert("Validação", "Selecione uma cidade.");
    if (!categoryId) return Alert.alert("Validação", "Selecione uma categoria.");

    // ✅ validações novas
    if (clientType === "Outro" && !clientTypeOther.trim()) {
      return Alert.alert("Validação", "Digite o tipo de cliente (Outro).");
    }
    if (isFgvClient === "Sim" && !representativeId) {
      return Alert.alert("Validação", "Selecione o representante que atende o cliente.");
    }

    try {
      setSaving(true);

      const { data: leadInserted, error: leadErr }: any = await supabase
        .from("leads")
        .insert({
          client_name: clientName.trim(),
          contact: contact.trim(),
          state_code: stateCode,
          city_name: cityName,
          category_id: categoryId,

          // ✅ NOVOS CAMPOS
          client_type: clientType,
          client_type_other: clientType === "Outro" ? clientTypeOther.trim() : null,
          is_fgv_client: isFgvClient === "Sim",
          representative_id: isFgvClient === "Sim" ? representativeId : null,
        })
        .select("id")
        .single();

      if (leadErr) throw leadErr;

      const leadId = leadInserted.id;
      const noveltyRows = Array.from(selectedNovelties).map((noveltyId) => ({
        lead_id: leadId,
        novelty_id: noveltyId,
      }));

      if (noveltyRows.length > 0) {
        const { error: novErr }: any = await supabase.from("lead_novelties").insert(noveltyRows);
        if (novErr) throw novErr;
      }

      // reset
      setClientName("");
      setContact("");
      setSelectedNovelties(new Set());
      setClientType("Marceneiro");
      setClientTypeOther("");
      setIsFgvClient("Nao");
      setRepresentativeId(null);

      Alert.alert("Sucesso", "Dados salvos com sucesso!");
    } catch (e: any) {
      Alert.alert("Erro ao salvar", e.message);
    } finally {
      setSaving(false);
    }
  }

  const HeaderBrand = () => (
    <View style={styles.brand}>
      <Image source={LogoFGV} style={styles.logo} />
      <Text style={styles.brandTitle}>Coleta de Clientes</Text>
      <Text style={styles.brandSubtitle}>Preencha os dados e salve no sistema</Text>
    </View>
  );

  const pickerTextStyle =
    Platform.OS === "ios"
      ? { color: COLORS.text, fontSize: 16 }
      : { color: COLORS.text };

  if (!session) {
    return (
      <SafeAreaView style={styles.page}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView contentContainerStyle={styles.centered} keyboardShouldPersistTaps="handled">
            <HeaderBrand />

            <View style={styles.card}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                value={loginEmail}
                onChangeText={setLoginEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="ex: teste@empresa.com"
                placeholderTextColor={COLORS.muted}
                style={styles.input}
              />

              <Text style={[styles.label, { marginTop: 12 }]}>Senha</Text>
              <TextInput
                value={loginPass}
                onChangeText={setLoginPass}
                secureTextEntry
                placeholder="sua senha"
                placeholderTextColor={COLORS.muted}
                style={styles.input}
              />

              <TouchableOpacity
                onPress={signIn}
                activeOpacity={0.9}
                style={styles.primaryButton}
                disabled={loadingLogin}
              >
                {loadingLogin ? <ActivityIndicator /> : <Text style={styles.primaryButtonText}>Entrar</Text>}
              </TouchableOpacity>

              <Text style={styles.helper}>
                Dica: crie os usuários em Authentication → Users (um por coletor).
              </Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={signOut} style={styles.logoutBtn}>
            <Text style={styles.logoutText}>Sair</Text>
          </TouchableOpacity>

          <HeaderBrand />

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Novo cadastro</Text>

            <Text style={styles.label}>Nome do Cliente</Text>
            <TextInput
              value={clientName}
              onChangeText={setClientName}
              placeholder="Nome completo"
              placeholderTextColor={COLORS.muted}
              style={styles.input}
            />

            <Text style={[styles.label, { marginTop: 12 }]}>Contato (Email ou WhatsApp)</Text>
            <TextInput
              value={contact}
              onChangeText={setContact}
              autoCapitalize="none"
              keyboardType={keyboardType as any}
              placeholder="ex: (41) 99999-9999 ou email"
              placeholderTextColor={COLORS.muted}
              style={styles.input}
            />

            {/* ✅ NOVO: Tipo de cliente */}
            <Text style={[styles.label, { marginTop: 12 }]}>Tipo de cliente</Text>
            <View style={styles.pickerWrap}>
              <Picker
                selectedValue={clientType}
                onValueChange={(v) => setClientType(v)}
                style={[styles.picker, pickerTextStyle]}
                itemStyle={pickerTextStyle as any}
              >
                {CLIENT_TYPES.map((t) => (
                  <Picker.Item key={t} label={t} value={t} />
                ))}
              </Picker>
            </View>

            {clientType === "Outro" && (
              <>
                <Text style={[styles.label, { marginTop: 12 }]}>Qual?</Text>
                <TextInput
                  value={clientTypeOther}
                  onChangeText={setClientTypeOther}
                  placeholder="Digite o tipo de cliente"
                  placeholderTextColor={COLORS.muted}
                  style={styles.input}
                />
              </>
            )}

            {/* ✅ Estado */}
            <Text style={[styles.label, { marginTop: 12 }]}>Estado</Text>
            <View style={styles.pickerWrap}>
              <Picker
                selectedValue={stateCode}
                onValueChange={setStateCode}
                style={[styles.picker, pickerTextStyle]}
                itemStyle={pickerTextStyle as any}
              >
                {STATES.map((uf) => (
                  <Picker.Item key={uf} label={uf} value={uf} />
                ))}
              </Picker>
            </View>

            {/* ✅ Cidade */}
            <Text style={[styles.label, { marginTop: 12 }]}>Cidade</Text>
            <View style={styles.pickerWrap}>
              {loadingCities ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator />
                  <Text style={{ color: COLORS.text, marginLeft: 10 }}>Carregando cidades...</Text>
                </View>
              ) : (
                <Picker
                  selectedValue={cityName}
                  onValueChange={setCityName}
                  style={[styles.picker, pickerTextStyle]}
                  itemStyle={pickerTextStyle as any}
                >
                  {cities.map((c) => (
                    <Picker.Item key={c} label={c} value={c} />
                  ))}
                </Picker>
              )}
            </View>

            {/* ✅ Categoria */}
            <Text style={[styles.label, { marginTop: 12 }]}>Categoria de produto</Text>
            <View style={styles.pickerWrap}>
              <Picker
                selectedValue={categoryId}
                onValueChange={(v) => setCategoryId(v)}
                style={[styles.picker, pickerTextStyle]}
                itemStyle={pickerTextStyle as any}
              >
                {categories.map((cat) => (
                  <Picker.Item key={cat.id} label={cat.name} value={cat.id} />
                ))}
              </Picker>
            </View>

            {/* ✅ NOVO: Já é cliente da FGV */}
            <Text style={[styles.label, { marginTop: 12 }]}>Já é cliente da FGV?</Text>
            <View style={styles.pickerWrap}>
              <Picker
                selectedValue={isFgvClient}
                onValueChange={(v) => setIsFgvClient(v)}
                style={[styles.picker, pickerTextStyle]}
                itemStyle={pickerTextStyle as any}
              >
                <Picker.Item label="Não" value="Nao" />
                <Picker.Item label="Sim" value="Sim" />
              </Picker>
            </View>

            {isFgvClient === "Sim" && (
              <>
                <Text style={[styles.label, { marginTop: 12 }]}>Representante</Text>
                <View style={styles.pickerWrap}>
                  <Picker
                    selectedValue={representativeId}
                    onValueChange={(v) => setRepresentativeId(v)}
                    style={[styles.picker, pickerTextStyle]}
                    itemStyle={pickerTextStyle as any}
                  >
                    {representatives.map((r) => (
                      <Picker.Item key={r.id} label={r.name} value={r.id} />
                    ))}
                  </Picker>
                </View>
              </>
            )}

            <Text style={[styles.label, { marginTop: 16 }]}>Novidades (marque o que interessou)</Text>

            <View style={{ gap: 10, marginTop: 6 }}>
              {novelties.map((n) => {
                const checked = selectedNovelties.has(n.id);
                return (
                  <TouchableOpacity
                    key={n.id}
                    onPress={() => toggleNovelty(n.id)}
                    activeOpacity={0.9}
                    style={[styles.noveltyRow, checked && styles.noveltyRowChecked]}
                  >
                    <Text style={styles.noveltyText}>{n.name}</Text>
                    <Text style={styles.noveltyCheck}>{checked ? "✅" : "⬜"}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              onPress={saveLead}
              activeOpacity={0.9}
              style={[styles.primaryButton, { marginTop: 16 }]}
              disabled={saving}
            >
              {saving ? <ActivityIndicator /> : <Text style={styles.primaryButtonText}>Salvar</Text>}
            </TouchableOpacity>
          </View>

          <View style={{ height: 24 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.bg },
  centered: { padding: 16, paddingTop: 24, justifyContent: "center" },
  content: { padding: 16, paddingTop: 16 },

  brand: { alignItems: "center", marginBottom: 14 },
  logo: { width: 260, height: 140, resizeMode: "contain", marginBottom: 8 },
  brandTitle: { color: COLORS.primary, fontSize: 22, fontWeight: "800", textAlign: "center" },
  brandSubtitle: { color: COLORS.text, opacity: 0.7, marginTop: 6, textAlign: "center" },

  logoutBtn: { alignSelf: "flex-end", paddingVertical: 6, paddingHorizontal: 10, marginBottom: 6 },
  logoutText: { color: COLORS.primary, fontWeight: "800", fontSize: 16 },

  card: { backgroundColor: COLORS.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  sectionTitle: { color: COLORS.primary, fontSize: 18, fontWeight: "800", marginBottom: 12 },
  label: { color: COLORS.text, fontWeight: "700", marginBottom: 6 },

  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "#FFFFFF",
    color: COLORS.text,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 10,
  },

  pickerWrap: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    overflow: "hidden",
  },
  picker: { color: COLORS.text },

  loadingRow: { flexDirection: "row", alignItems: "center", padding: 12 },

  primaryButton: { backgroundColor: COLORS.primary, paddingVertical: 14, borderRadius: 12, alignItems: "center", marginTop: 14 },
  primaryButtonText: { color: "#000000", fontWeight: "900", fontSize: 16 },

  helper: { color: COLORS.text, opacity: 0.7, marginTop: 10, fontSize: 12, lineHeight: 16 },

  noveltyRow: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  noveltyRowChecked: { borderColor: COLORS.primary },
  noveltyText: { color: COLORS.text, fontWeight: "700", flex: 1, paddingRight: 10 },
  noveltyCheck: { fontSize: 18 },
});
