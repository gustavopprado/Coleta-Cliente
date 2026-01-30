import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  SafeAreaView,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
  Platform,
} from "react-native";
import { supabase } from "@/src/lib/supabase";

const COLORS = {
  bg: "#D8D9DB",
  primary: "#7BC258",
  text: "#000000",
  muted: "#5A5A5A",
  card: "#FFFFFF",
  border: "#BFC0C2",
  barBg: "#ECEDEE",
};

type LeadRow = {
  id: number;
  state_code: string | null;
  category_id: number | null;
  created_at?: string | null;

  client_type?: string | null;
  client_type_other?: string | null;
  is_fgv_client?: boolean | null;
  representative_id?: number | null;
};

type NamedRow = { id: number; name: string; active?: boolean };
type LeadNoveltyRow = { lead_id: number; novelty_id: number };

type RangeKey = "7d" | "30d" | "all";

function startDateForRange(range: RangeKey) {
  if (range === "all") return null;
  const d = new Date();
  d.setDate(d.getDate() - (range === "7d" ? 7 : 30));
  return d.toISOString();
}

function toTopN(arr: { label: string; value: number }[], n = 5) {
  return [...arr].sort((a, b) => b.value - a.value).slice(0, n);
}

function BarRow({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? value / max : 0;
  return (
    <View style={styles.barRow}>
      <View style={styles.barLabelWrap}>
        <Text style={styles.barLabel} numberOfLines={1}>{label}</Text>
        <Text style={styles.barValue}>{value}</Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${Math.max(4, pct * 100)}%` }]} />
      </View>
    </View>
  );
}

export default function DashboardScreen() {
  const [range, setRange] = useState<RangeKey>("30d");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [totalLeads, setTotalLeads] = useState(0);

  const [topStates, setTopStates] = useState<{ label: string; value: number }[]>([]);
  const [topCategories, setTopCategories] = useState<{ label: string; value: number }[]>([]);
  const [topNovelties, setTopNovelties] = useState<{ label: string; value: number }[]>([]);

  // ✅ NOVOS GRÁFICOS
  const [topClientTypes, setTopClientTypes] = useState<{ label: string; value: number }[]>([]);
  const [fgvClientSplit, setFgvClientSplit] = useState<{ label: string; value: number }[]>([]);
  const [topRepresentatives, setTopRepresentatives] = useState<{ label: string; value: number }[]>([]);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const maxStates = useMemo(() => Math.max(0, ...topStates.map((i) => i.value)), [topStates]);
  const maxCats = useMemo(() => Math.max(0, ...topCategories.map((i) => i.value)), [topCategories]);
  const maxNovs = useMemo(() => Math.max(0, ...topNovelties.map((i) => i.value)), [topNovelties]);

  const maxTypes = useMemo(() => Math.max(0, ...topClientTypes.map((i) => i.value)), [topClientTypes]);
  const maxSplit = useMemo(() => Math.max(0, ...fgvClientSplit.map((i) => i.value)), [fgvClientSplit]);
  const maxReps = useMemo(() => Math.max(0, ...topRepresentatives.map((i) => i.value)), [topRepresentatives]);

  const load = useCallback(async () => {
    setErrorMsg(null);
    setLoading(true);

    try {
      const sessionRes = await supabase.auth.getSession();
      if (!sessionRes.data.session) {
        setErrorMsg("Você precisa estar logado para ver o dashboard.");
        setLoading(false);
        return;
      }

      const startISO = startDateForRange(range);

      let leadsQuery = supabase
        .from("leads")
        .select("id,state_code,category_id,created_at,client_type,client_type_other,is_fgv_client,representative_id");

      if (startISO) leadsQuery = leadsQuery.gte("created_at", startISO);

      const leadsRes = await leadsQuery;
      if (leadsRes.error) throw leadsRes.error;

      const leads = (leadsRes.data ?? []) as LeadRow[];
      setTotalLeads(leads.length);

      if (leads.length === 0) {
        setTopStates([]);
        setTopCategories([]);
        setTopNovelties([]);
        setTopClientTypes([]);
        setFgvClientSplit([]);
        setTopRepresentatives([]);
        setLoading(false);
        return;
      }

      const [catsRes, novRes, lnRes, repsRes] = await Promise.all([
        supabase.from("categories").select("id,name"),
        supabase.from("novelties").select("id,name"),
        supabase.from("lead_novelties").select("lead_id,novelty_id"),
        supabase.from("representatives").select("id,name,active"),
      ]);

      if (catsRes.error) throw catsRes.error;
      if (novRes.error) throw novRes.error;
      if (lnRes.error) throw lnRes.error;
      if (repsRes.error) throw repsRes.error;

      const catNameById = new Map<number, string>((catsRes.data ?? []).map((c: any) => [c.id, c.name]));
      const novNameById = new Map<number, string>((novRes.data ?? []).map((n: any) => [n.id, n.name]));
      const repNameById = new Map<number, string>(
        ((repsRes.data ?? []) as NamedRow[]).map((r) => [r.id, r.name])
      );

      const ln = (lnRes.data ?? []) as LeadNoveltyRow[];

      // ===== agregações base =====
      const stateCount = new Map<string, number>();
      const catCount = new Map<number, number>();

      // ✅ novos
      const typeCount = new Map<string, number>();
      let fgvYes = 0;
      let fgvNo = 0;
      const repCount = new Map<number, number>();

      for (const l of leads) {
        const uf = l.state_code ?? "—";
        stateCount.set(uf, (stateCount.get(uf) ?? 0) + 1);

        if (l.category_id != null) {
          catCount.set(l.category_id, (catCount.get(l.category_id) ?? 0) + 1);
        }

        // Tipo de cliente (se for Outro, usa o texto digitado)
        const rawType = (l.client_type ?? "—").trim();
        const typeLabel =
          rawType === "Outro"
            ? (l.client_type_other?.trim() ? `Outro: ${l.client_type_other.trim()}` : "Outro")
            : rawType || "—";

        typeCount.set(typeLabel, (typeCount.get(typeLabel) ?? 0) + 1);

        // Já é cliente?
        if (l.is_fgv_client) fgvYes++;
        else fgvNo++;

        // Representante (somente quando for cliente)
        if (l.is_fgv_client && l.representative_id != null) {
          repCount.set(l.representative_id, (repCount.get(l.representative_id) ?? 0) + 1);
        }
      }

      // Novidades por lead do período
      const leadIdSet = new Set<number>(leads.map((l) => l.id));
      const novCount = new Map<number, number>();
      for (const row of ln) {
        if (!leadIdSet.has(row.lead_id)) continue;
        novCount.set(row.novelty_id, (novCount.get(row.novelty_id) ?? 0) + 1);
      }

      // montar arrays
      const statesArr = Array.from(stateCount.entries()).map(([label, value]) => ({ label, value }));
      const catsArr = Array.from(catCount.entries()).map(([id, value]) => ({
        label: catNameById.get(id) ?? `Categoria #${id}`,
        value,
      }));
      const novArr = Array.from(novCount.entries()).map(([id, value]) => ({
        label: novNameById.get(id) ?? `Produto #${id}`,
        value,
      }));

      const typesArr = Array.from(typeCount.entries()).map(([label, value]) => ({ label, value }));
      const splitArr = [
        { label: "Sim (já é cliente)", value: fgvYes },
        { label: "Não (novo cliente)", value: fgvNo },
      ];

      const repsArr = Array.from(repCount.entries()).map(([id, value]) => ({
        label: repNameById.get(id) ?? `Representante #${id}`,
        value,
      }));

      setTopStates(toTopN(statesArr, 5));
      setTopCategories(toTopN(catsArr, 5));
      setTopNovelties(toTopN(novArr, 5));

      setTopClientTypes(toTopN(typesArr, 5));
      setFgvClientSplit(splitArr);
      setTopRepresentatives(toTopN(repsArr, 5));
    } catch (e: any) {
      setErrorMsg(e?.message ?? "Erro ao carregar o dashboard.");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={styles.title}>Dashboard</Text>
        <Text style={styles.subtitle}>Acompanhe o desempenho da coleta</Text>

        <View style={styles.segment}>
          <SegButton label="7 dias" active={range === "7d"} onPress={() => setRange("7d")} />
          <SegButton label="30 dias" active={range === "30d"} onPress={() => setRange("30d")} />
          <SegButton label="Tudo" active={range === "all"} onPress={() => setRange("all")} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Total de cadastros</Text>
          {loading ? (
            <MiniLoading />
          ) : errorMsg ? (
            <Text style={styles.errorText}>{errorMsg}</Text>
          ) : (
            <Text style={styles.bigNumber}>{totalLeads}</Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Estados mais cadastrados</Text>
          {loading ? <MiniLoading /> : <ChartBlock items={topStates} max={maxStates} emptyText="Nenhum cadastro no período." />}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Categorias de maior interesse</Text>
          {loading ? <MiniLoading /> : <ChartBlock items={topCategories} max={maxCats} emptyText="Nenhuma categoria registrada." />}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Produtos/novidades com mais interesse</Text>
          {loading ? <MiniLoading /> : <ChartBlock items={topNovelties} max={maxNovs} emptyText="Nenhuma novidade marcada." />}
        </View>

        {/* ✅ NOVOS BLOCOS */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Tipos de cliente (mais cadastrados)</Text>
          {loading ? <MiniLoading /> : <ChartBlock items={topClientTypes} max={maxTypes} emptyText="Sem dados." />}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Já é cliente da FGV?</Text>
          {loading ? <MiniLoading /> : <ChartBlock items={fgvClientSplit} max={maxSplit} emptyText="Sem dados." />}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Representantes (clientes já atendidos)</Text>
          {loading ? <MiniLoading /> : <ChartBlock items={topRepresentatives} max={maxReps} emptyText="Nenhum cliente marcado como 'Sim'." />}
        </View>

        <View style={{ height: 24 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function MiniLoading() {
  return (
    <View style={styles.loadingRow}>
      <ActivityIndicator />
      <Text style={styles.loadingText}>Carregando...</Text>
    </View>
  );
}

function ChartBlock({
  items,
  max,
  emptyText,
}: {
  items: { label: string; value: number }[];
  max: number;
  emptyText: string;
}) {
  if (!items || items.length === 0) return <Text style={styles.muted}>{emptyText}</Text>;
  return (
    <View style={{ marginTop: 8 }}>
      {items.map((it) => (
        <BarRow key={it.label} label={it.label} value={it.value} max={max} />
      ))}
    </View>
  );
}

function SegButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.9} style={[styles.segBtn, active && styles.segBtnActive]}>
      <Text style={[styles.segText, active && styles.segTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingTop: 12 },

  title: { color: COLORS.primary, fontSize: 26, fontWeight: "900" },
  subtitle: { color: COLORS.text, opacity: 0.7, marginTop: 4, marginBottom: 12 },

  segment: { flexDirection: "row", gap: 8, marginBottom: 12 },
  segBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1,
    borderColor: COLORS.border, backgroundColor: COLORS.card, alignItems: "center",
  },
  segBtnActive: { borderColor: COLORS.primary },
  segText: { color: COLORS.text, fontWeight: "800" },
  segTextActive: { color: COLORS.primary },

  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 12,
  },

  cardTitle: { color: COLORS.primary, fontSize: 16, fontWeight: "900", marginBottom: 6 },
  bigNumber: { color: COLORS.text, fontSize: 44, fontWeight: "900", marginTop: 6 },

  muted: { color: COLORS.text, opacity: 0.65, marginTop: 8 },
  errorText: { color: "#B00020", fontWeight: "700", marginTop: 6 },

  loadingRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  loadingText: { color: COLORS.text, marginLeft: 10 },

  barRow: { marginTop: 10 },
  barLabelWrap: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  barLabel: { color: COLORS.text, fontWeight: "800", flex: 1, paddingRight: 10 },
  barValue: { color: COLORS.text, fontWeight: "900" },

  barTrack: { height: 12, backgroundColor: COLORS.barBg, borderRadius: 999, overflow: "hidden", marginTop: 6 },
  barFill: { height: "100%", backgroundColor: COLORS.primary, borderRadius: 999 },
});
