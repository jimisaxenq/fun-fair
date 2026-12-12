
import {
  Trophy, CalendarDays, Users, Goal, ArrowUpRight, Menu, X,
  ChevronRight, Shield, Zap, LogOut, LockKeyhole,
  UserPlus, Eye, EyeOff, Swords, Crown
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import "./App.css";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

const TOURNAMENT_DATE = "12 DECEMBER 2026";
const MIN_PLAYERS = 8;
const MAX_PLAYERS = 32;

function makeFixtures(players) {
  if (players.length < 2) return [];

  const list = [...players].sort((a, b) => a.slot - b.slot);

  if (list.length % 2) list.push(null);

  const rounds = list.length - 1;
  const half = list.length / 2;
  const schedule = [];
  let rotation = [...list];

  for (let round = 0; round < rounds; round += 1) {
    for (let i = 0; i < half; i += 1) {
      const first = rotation[i];
      const second = rotation[rotation.length - 1 - i];

      if (first && second) {
        const home = round % 2 === 0 ? first : second;
        const away = round % 2 === 0 ? second : first;

        schedule.push({
          id: `${round + 1}-${Math.min(home.slot, away.slot)}-${Math.max(home.slot, away.slot)}`,
          round: round + 1,
          home,
          away
        });
      }
    }

    rotation = [
      rotation[0],
      rotation[rotation.length - 1],
      ...rotation.slice(1, -1)
    ];
  }

  return schedule;
}

function calculateStandings(players, fixtures) {
  const table = players.map((player) => ({
    ...player,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    gd: 0,
    points: 0
  }));

  const byId = new Map(table.map((p) => [p.id, p]));

  fixtures.forEach((match) => {
    if (match.home_goals == null || match.away_goals == null) return;

    const home = byId.get(match.home.id);
    const away = byId.get(match.away.id);

    if (!home || !away) return;

    home.played += 1;
    away.played += 1;

    home.goalsFor += match.home_goals;
    home.goalsAgainst += match.away_goals;

    away.goalsFor += match.away_goals;
    away.goalsAgainst += match.home_goals;

    if (match.home_goals > match.away_goals) {
      home.won += 1;
      home.points += 3;
      away.lost += 1;
    } else if (match.home_goals < match.away_goals) {
      away.won += 1;
      away.points += 3;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
    }
  });

  return table
    .map((p) => ({
      ...p,
      gd: p.goalsFor - p.goalsAgainst
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.gd - a.gd ||
        b.goalsFor - a.goalsFor ||
        a.slot - b.slot
    );
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [loginType, setLoginType] = useState("player");
  const [players, setPlayers] = useState([]);
  const [fixtures, setFixtures] = useState([]);
  const [goals, setGoals] = useState([]);
  const [championshipWinner, setChampionshipWinner] = useState(null);
  const [tournamentArchives, setTournamentArchives] = useState([]);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveMessage, setArchiveMessage] = useState("");
  const [editionName, setEditionName] = useState("Fun Fair Championship 26");
  const [winnerBusy, setWinnerBusy] = useState(false);
  const [winnerMessage, setWinnerMessage] = useState("");
  const [goalDrafts, setGoalDrafts] = useState({});

  const [scoreDrafts, setScoreDrafts] = useState({});
  const [matchBusy, setMatchBusy] = useState(false);
  const [matchMessage, setMatchMessage] = useState("");

  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState("signup");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("table");
  const [roundFilter, setRoundFilter] = useState("all");

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let alive = true;

    fetchChampionshipWinner();
    fetchTournamentArchives();

    supabase.auth.getSession().then(async ({ data, error }) => {
      if (!alive) return;

      if (error) {
        setAuthError(error.message);
        setLoading(false);
        return;
      }

      setSession(data.session);

      if (data.session) {
        await loadPlayerData(data.session);
      } else {
        setLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!alive) return;

        setSession(nextSession);

        if (nextSession) {
          setTimeout(() => {
            if (alive) loadPlayerData(nextSession);
          }, 0);
        } else {
          setProfile(null);
          setPlayers([]);
          setFixtures([]);
          setGoals([]);
          setGoalDrafts({});
          setIsAdmin(false);
          setLoading(false);
        }
      }
    );

    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function fetchChampionshipWinner() {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from("championship_winner")
        .select("id, champion_player_id, runner_up_player_id, third_place_player_id, champion_username, runner_up_username, third_place_username, declared_at")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      setChampionshipWinner(data || null);
    } catch (error) {
      console.error("Winner announcement loading error:", error);
    }
  }

  async function fetchTournamentArchives() {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from("tournament_archives")
        .select("id, edition_name, archived_at, snapshot")
        .order("archived_at", { ascending: false });
      if (error) throw error;
      setTournamentArchives(data || []);
    } catch (error) {
      console.error("Tournament archive loading error:", error);
    }
  }

  async function loadPlayerData(currentSession) {
    if (!supabase || !currentSession?.user?.id) return;

    setLoading(true);
    setAuthError("");

    try {
      // First, identify the signed-in user from the profiles table.
      const { data: myProfile, error: profileError } = await supabase
        .from("profiles")
        .select("id, username, role, slot:player_number")
        .eq("id", currentSession.user.id)
        .single();

      if (profileError || !myProfile) {
        throw new Error(
          profileError?.message || "Your profile could not be found."
        );
      }

      const userIsAdmin = myProfile.role === "admin";

      // Only player accounts are included in the public player roster.
      const { data: roster, error: rosterError } = await supabase
        .from("profiles")
        .select("id, username, slot:player_number")
        .eq("role", "player")
        .order("player_number", { ascending: true });

      if (rosterError) {
        throw new Error(
          `Could not load the player list: ${rosterError.message}`
        );
      }

      // Load saved fixtures and results.
      const { data: savedMatches, error: matchesError } = await supabase
        .from("matches")
        .select(
          "id, round, home_player_id, away_player_id, home_goals, away_goals, status, confirmed_at"
        )
        .order("round")
        .order("id");

      if (matchesError) {
        throw new Error(
          `Could not load fixtures: ${matchesError.message}`
        );
      }

      const playerList = roster || [];

      const mappedFixtures = (savedMatches || [])
        .map((match) => ({
          ...match,
          home: playerList.find(
            (player) => player.id === match.home_player_id
          ),
          away: playerList.find(
            (player) => player.id === match.away_player_id
          )
        }))
        .filter((match) => match.home && match.away);

      // Goalscorers are the footballers inside FC 26 (for example, Yamal or Mbappe),
      // not the people controlling the teams.
      const { data: savedGoals, error: goalsError } = await supabase
        .from("match_goals")
        .select("id, match_id, scorer_name, minute, team_side")
        .order("minute", { ascending: true, nullsFirst: false });

      if (goalsError) throw goalsError;
      setGoals(savedGoals || []);
      setIsAdmin(userIsAdmin);
      setProfile(myProfile);
      setPlayers(playerList);
      setFixtures(mappedFixtures);
      await fetchChampionshipWinner();
    } catch (error) {
      console.error("Championship loading error:", error);
      setAuthError(
        error.message || "We couldn't load your championship account."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleAuth(event) {
    event.preventDefault();
    setAuthError("");

    const cleanUsername = username.trim();

    if (!/^[a-zA-Z0-9_]{3,18}$/.test(cleanUsername)) {
      setAuthError(
        "Username must be 3–18 characters and use only letters, numbers or underscores."
      );
      return;
    }

    if (password.length < 8) {
      setAuthError("Your password must be at least 8 characters.");
      return;
    }

    if (!supabase) {
      setAuthError(
        "The website still needs its Supabase URL and anon key in the .env file."
      );
      return;
    }

    if (loginType === "admin" && authMode === "signup") {
      setAuthError(
        "Admin accounts are created securely by the tournament owner. Please log in."
      );
      return;
    }

    setAuthBusy(true);

    try {
      // These synthetic addresses are internal login identifiers.
      // Users only enter their username and password.
      const syntheticEmail =
        loginType === "admin"
          ? `${cleanUsername.toLowerCase()}@fc-login.invalid`
          : `${cleanUsername.toLowerCase()}@accounts.funfair26.invalid`;

      const result =
        authMode === "signup"
          ? await supabase.auth.signUp({
              email: syntheticEmail,
              password,
              options: {
                data: {
                  username: cleanUsername
                }
              }
            })
          : await supabase.auth.signInWithPassword({
              email: syntheticEmail,
              password
            });

      if (result.error) {
        const message = result.error.message || "Authentication failed.";

        if (
          authMode === "signup" &&
          /already registered|already exists/i.test(message)
        ) {
          setAuthError(
            "That username is already registered. Please log in instead."
          );
        } else if (
          loginType === "admin" &&
          /invalid login credentials/i.test(message)
        ) {
          setAuthError(
            "Admin login failed. Check the administrator username and password."
          );
        } else {
          setAuthError(message);
        }

        return;
      }

      if (authMode === "signup" && !result.data.session) {
        setAuthError(
          "Your account was created, but email confirmation is enabled. The tournament owner must turn off Confirm email in Supabase Authentication settings before username-only registration can work."
        );
        return;
      }

      if (result.data.session) {
        setSession(result.data.session);
        await loadPlayerData(result.data.session);
      }
    } catch (error) {
      console.error("Authentication error:", error);
      setAuthError(error.message || "Something went wrong. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    if (supabase) {
      await supabase.auth.signOut();
    }

    setProfile(null);
    setPlayers([]);
    setFixtures([]);
    setGoals([]);
    setGoalDrafts({});
    setIsAdmin(false);
    setSession(null);
    setAuthError("");
    setPassword("");
    setUsername("");
    setAuthMode("signup");
    setLoginType("player");
  }

  const standings = useMemo(
    () => calculateStandings(players, fixtures),
    [players, fixtures]
  );

  const rounds = useMemo(
    () => [...new Set(fixtures.map((fixture) => fixture.round))],
    [fixtures]
  );

  const visibleFixtures =
    roundFilter === "all"
      ? fixtures
      : fixtures.filter(
          (fixture) => fixture.round === Number(roundFilter)
        );

  const totalMatches =
    fixtures.length || (players.length * (players.length - 1)) / 2;

  const canStart =
    players.length >= MIN_PLAYERS &&
    players.length <= MAX_PLAYERS;

  async function generateAndSaveFixtures() {
    if (!isAdmin || !supabase) return;

    if (!canStart) {
      setMatchMessage(
        `You need between ${MIN_PLAYERS} and ${MAX_PLAYERS} registered players to generate the official fixtures.`
      );
      return;
    }

    if (fixtures.length) {
      setMatchMessage(
        "Fixtures have already been generated and saved. They will not be replaced automatically."
      );
      return;
    }

    setMatchBusy(true);
    setMatchMessage("");

    try {
      const generated = makeFixtures(players);

      const rows = generated.map((fixture) => ({
        round: fixture.round,
        home_player_id: fixture.home.id,
        away_player_id: fixture.away.id,
        status: "scheduled"
      }));

      const { data, error } = await supabase
        .from("matches")
        .insert(rows)
        .select(
          "id, round, home_player_id, away_player_id, home_goals, away_goals, status, confirmed_at"
        );

      if (error) throw error;

      const savedFixtures = (data || [])
        .map((match) => ({
          ...match,
          home: players.find(
            (player) => player.id === match.home_player_id
          ),
          away: players.find(
            (player) => player.id === match.away_player_id
          )
        }))
        .filter((match) => match.home && match.away);

      setFixtures(savedFixtures);
      setMatchMessage(
        `${savedFixtures.length} fixtures generated and saved successfully.`
      );
    } catch (error) {
      console.error("Fixture generation error:", error);
      setMatchMessage(`Could not save fixtures: ${error.message}`);
    } finally {
      setMatchBusy(false);
    }
  }

  async function confirmMatchResult(matchId) {
    if (!isAdmin || !supabase) return;

    const draft = scoreDrafts[matchId] || {};

    const homeGoals = Number(draft.home);
    const awayGoals = Number(draft.away);

    if (
      !Number.isInteger(homeGoals) ||
      !Number.isInteger(awayGoals) ||
      homeGoals < 0 ||
      awayGoals < 0 ||
      draft.home === "" ||
      draft.away === "" ||
      draft.home == null ||
      draft.away == null
    ) {
      setMatchMessage(
        "Enter a whole-number score of zero or higher for both teams."
      );
      return;
    }

    setMatchBusy(true);
    setMatchMessage("");

    try {
      const { data, error } = await supabase
        .from("matches")
        .update({
          home_goals: homeGoals,
          away_goals: awayGoals,
          status: "confirmed",
          confirmed_at: new Date().toISOString(),
          confirmed_by: session.user.id
        })
        .eq("id", matchId)
        .select(
          "id, round, home_player_id, away_player_id, home_goals, away_goals, status, confirmed_at"
        )
        .single();

      if (error) throw error;

      setFixtures((oldFixtures) =>
        oldFixtures.map((match) =>
          match.id === matchId
            ? {
                ...data,
                home: match.home,
                away: match.away
              }
            : match
        )
      );

      setMatchMessage("Match result saved successfully.");
    } catch (error) {
      console.error("Match result error:", error);
      setMatchMessage(`Could not save result: ${error.message}`);
    } finally {
      setMatchBusy(false);
    }
  }

  const allFixturesConfirmed =
    fixtures.length > 0 && fixtures.every((match) => match.status === "confirmed");

  async function declareChampionshipWinner() {
    if (!isAdmin || !supabase) return;
    if (!allFixturesConfirmed) {
      setWinnerMessage("Every fixture must have a confirmed result before the winners can be declared.");
      return;
    }
    if (standings.length < 3) {
      setWinnerMessage("At least three registered players are required to declare the top three.");
      return;
    }

    const [champion, runnerUp, thirdPlace] = standings;
    setWinnerBusy(true);
    setWinnerMessage("");
    try {
      const { data, error } = await supabase
        .from("championship_winner")
        .upsert({
          id: 1,
          champion_player_id: champion.id,
          runner_up_player_id: runnerUp.id,
          third_place_player_id: thirdPlace.id,
          champion_username: champion.username,
          runner_up_username: runnerUp.username,
          third_place_username: thirdPlace.username,
          declared_by: session.user.id,
          declared_at: new Date().toISOString()
        }, { onConflict: "id" })
        .select("id, champion_player_id, runner_up_player_id, third_place_player_id, champion_username, runner_up_username, third_place_username, declared_at")
        .single();
      if (error) throw error;
      setChampionshipWinner(data);
      setWinnerMessage("The championship winners have been announced and saved.");
    } catch (error) {
      console.error("Winner declaration error:", error);
      setWinnerMessage(`Could not declare the winners: ${error.message}`);
    } finally {
      setWinnerBusy(false);
    }
  }

  async function addMatchGoal(matchId, teamSide) {
    if (!isAdmin || !supabase) return;
    const draft = goalDrafts[matchId]?.[teamSide] || {};
    const scorerName = (draft.scorerName || "").trim();
    if (!scorerName) {
      setMatchMessage("Type the name of the FC 26 footballer who scored (for example, Yamal, Mbappe or Olise).");
      return;
    }

    const minuteValue = draft.minute === "" || draft.minute == null
      ? null
      : Number(draft.minute);
    if (minuteValue !== null &&
        (!Number.isInteger(minuteValue) || minuteValue < 0 || minuteValue > 130)) {
      setMatchMessage("Enter a valid goal minute between 0 and 130, or leave it blank.");
      return;
    }

    setMatchBusy(true);
    setMatchMessage("");
    try {
      const { data, error } = await supabase
        .from("match_goals")
        .insert({ match_id: matchId, scorer_name: scorerName, scorer_player_id: null, minute: minuteValue, team_side: teamSide })
        .select("id, match_id, scorer_name, minute, team_side")
        .single();
      if (error) throw error;

      setGoals((old) => [...old, data]);
      setGoalDrafts((old) => ({
        ...old,
        [matchId]: { ...(old[matchId] || {}), [teamSide]: { scorerName: "", minute: "" } }
      }));
      setMatchMessage("Goalscorer recorded successfully.");
    } catch (error) {
      console.error("Add goalscorer error:", error);
      setMatchMessage(`Could not record goalscorer: ${error.message}`);
    } finally {
      setMatchBusy(false);
    }
  }

  async function updateMatchGoal(goalId, changes) {
    if (!isAdmin || !supabase) return;
    const scorerName = (changes.scorer_name || "").trim();
    if (!scorerName) {
      setMatchMessage("Goalscorer name cannot be empty.");
      return;
    }
    const minuteValue = changes.minute === "" || changes.minute == null
      ? null
      : Number(changes.minute);
    if (minuteValue !== null &&
        (!Number.isInteger(minuteValue) || minuteValue < 0 || minuteValue > 130)) {
      setMatchMessage("Enter a valid goal minute between 0 and 130, or leave it blank.");
      return;
    }

    setMatchBusy(true);
    setMatchMessage("");
    try {
      const { data, error } = await supabase
        .from("match_goals")
        .update({ scorer_name: scorerName, minute: minuteValue, team_side: changes.team_side ?? null })
        .eq("id", goalId)
        .select("id, match_id, scorer_name, minute, team_side")
        .single();
      if (error) throw error;
      setGoals((old) => old.map((goal) => goal.id === goalId ? data : goal));
      setMatchMessage("Goalscorer updated successfully.");
    } catch (error) {
      console.error("Update goalscorer error:", error);
      setMatchMessage(`Could not update goalscorer: ${error.message}`);
    } finally {
      setMatchBusy(false);
    }
  }

  async function deleteMatchGoal(goalId) {
    if (!isAdmin || !supabase) return;
    setMatchBusy(true);
    setMatchMessage("");
    try {
      const { error } = await supabase
        .from("match_goals")
        .delete()
        .eq("id", goalId);
      if (error) throw error;
      setGoals((old) => old.filter((goal) => goal.id !== goalId));
      setMatchMessage("Goal record deleted.");
    } catch (error) {
      console.error("Delete goalscorer error:", error);
      setMatchMessage(`Could not delete goal: ${error.message}`);
    } finally {
      setMatchBusy(false);
    }
  }

  async function archiveAndResetTournament() {
    if (!isAdmin || !supabase) return;

    if (!fixtures.length) {
      setArchiveMessage("There are no fixtures to archive. Generate and complete a tournament first.");
      return;
    }
    if (!allFixturesConfirmed) {
      setArchiveMessage("Every fixture must have a confirmed result before the tournament can be archived and reset.");
      return;
    }
    if (!championshipWinner) {
      setArchiveMessage("Declare the champion and podium before archiving this edition.");
      return;
    }

    const confirmation = window.prompt(
      "This permanently deletes every PLAYER account after archiving the tournament. Admin accounts are preserved. Type RESET PLAYERS to continue."
    );
    if (confirmation !== "RESET PLAYERS") {
      setArchiveMessage("Reset cancelled. No data was changed.");
      return;
    }

    setArchiveBusy(true);
    setArchiveMessage("");
    try {
      const snapshot = {
        editionName: editionName.trim(),
        archivedAt: new Date().toISOString(),
        standings: standings.map((player, index) => ({
          position: index + 1,
          playerId: player.id,
          username: player.username,
          slot: player.slot,
          played: player.played,
          won: player.won,
          drawn: player.drawn,
          lost: player.lost,
          goalsFor: player.goalsFor,
          goalsAgainst: player.goalsAgainst,
          goalDifference: player.gd,
          points: player.points
        })),
        fixtures: fixtures.map((match) => ({
          id: match.id,
          round: match.round,
          homePlayerId: match.home_player_id,
          homeUsername: match.home?.username || "Unknown player",
          awayPlayerId: match.away_player_id,
          awayUsername: match.away?.username || "Unknown player",
          homeGoals: match.home_goals,
          awayGoals: match.away_goals,
          status: match.status,
          confirmedAt: match.confirmed_at
        })),
        goals: goals.map((goal) => ({
          id: goal.id,
          matchId: goal.match_id,
          scorerName: goal.scorer_name,
          minute: goal.minute,
          teamSide: goal.team_side
        })),
        topScorers: topScorers.map((scorer, index) => ({
          position: index + 1,
          name: scorer.name,
          goals: scorer.goals,
          matchesScoredIn: scorer.matchesScoredIn
        })),
        winner: {
          champion: championshipWinner.champion_username,
          runnerUp: championshipWinner.runner_up_username,
          thirdPlace: championshipWinner.third_place_username,
          declaredAt: championshipWinner.declared_at
        }
      };

      const { data, error } = await supabase.rpc("archive_and_reset_tournament", {
        p_edition_name: editionName.trim(),
        p_snapshot: snapshot
      });
      if (error) throw error;

      setArchiveMessage(`Tournament archived successfully (archive ID: ${data}). Player accounts were deleted and the next edition is ready.`);
      await fetchTournamentArchives();
      await supabase.auth.signOut();
      window.location.reload();
    } catch (error) {
      console.error("Tournament archive/reset error:", error);
      setArchiveMessage(`Archive/reset failed. No partial reset should have been committed: ${error.message}`);
    } finally {
      setArchiveBusy(false);
    }
  }

  const topScorers = useMemo(() => {
    const totals = new Map();
    goals.forEach((goal) => {
      const name = (goal.scorer_name || "").trim();
      if (!name) return;
      const key = name.toLocaleLowerCase();
      const current = totals.get(key) || { name, goals: 0, appearances: new Set() };
      current.goals += 1;
      current.appearances.add(goal.match_id);
      totals.set(key, current);
    });
    return [...totals.values()]
      .map((scorer) => ({ ...scorer, matchesScoredIn: scorer.appearances.size }))
      .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name));
  }, [goals]);

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="loading-mark">26</div>
        <p>LOADING CHAMPIONSHIP...</p>
      </div>
    );
  }

  return (
    <div className="app">
      <div className="top-strip">
        <span>
          <Zap size={13} /> THE ULTIMATE FC 26 SHOWDOWN
        </span>
        <span className="top-date">{TOURNAMENT_DATE}</span>
      </div>

      <header className="header">
        <a
          href="#home"
          className="brand"
          onClick={() => setMenuOpen(false)}
        >
          <div className="brand-icon">
            <Trophy size={23} />
          </div>
          <div>
            <strong>FUN FAIR</strong>
            <span>
              CHAMPIONSHIP <i>26</i>
            </span>
          </div>
        </a>

        <button
          className="menu-toggle"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle navigation"
        >
          {menuOpen ? <X /> : <Menu />}
        </button>

        {session ? (
          <nav className={menuOpen ? "nav nav-open" : "nav"}>
            <button
              onClick={() => {
                setActiveTab("table");
                setMenuOpen(false);
              }}
            >
              League Table
            </button>
            <button
              onClick={() => {
                setActiveTab("fixtures");
                setMenuOpen(false);
              }}
            >
              Fixtures
            </button>
            <button
              onClick={() => {
                setActiveTab("scorers");
                setMenuOpen(false);
              }}
            >
              Top Scorers
            </button>
            <button
              onClick={() => {
                setActiveTab("team");
                setMenuOpen(false);
              }}
            >
              Team of Tournament
            </button>
          </nav>
        ) : (
          <div className="public-nav">
            <span>THE ROAD TO GLORY</span>
          </div>
        )}

        {session && (
          <button
            className="header-button logout-button"
            onClick={handleLogout}
          >
            <LogOut size={15} /> Log out
          </button>
        )}

        {!session && (
          <a href="#access" className="header-button">
            Player Access <ArrowUpRight size={16} />
          </a>
        )}
      </header>

      {!session ? (
        <main>
          <section className="hero public-hero" id="home">
            <div className="hero-content">
              <div className="eyebrow">
                <span className="live-dot" /> THE CHAMPIONSHIP BEGINS SOON
              </div>

              <h1>
                ONE GAME.
                <br />
                ONE <span>CHAMPION.</span>
              </h1>

              <p className="hero-description">
                The Fun Fair Championship brings the competition, the goals
                and the glory. Get registered and take your place on the
                road to the title.
              </p>

              <div className="hero-actions">
                <a href="#access" className="primary-button">
                  Join the Championship <ChevronRight size={18} />
                </a>
              </div>

              <div className="hero-meta">
                <div>
                  <CalendarDays size={17} />
                  <span>12 DECEMBER 2026</span>
                </div>
                <div>
                  <Users size={17} />
                  <span>8–32 PLAYERS</span>
                </div>
                <div>
                  <Trophy size={17} />
                  <span>FC 26 TOURNAMENT</span>
                </div>
              </div>
            </div>

            <div className="hero-art">
              <img
                className="hero-stadium-image"
                src="/images/stadium-night.jpg"
                alt="Football stadium illuminated for a night match"
              />
              <div className="hero-art-shade" />
              <div className="hero-side-label">FUN FAIR / EST. 2026</div>
              <div className="hero-bottom-label">
                THE ROAD TO GLORY STARTS HERE
              </div>
            </div>

            <div className="hero-number">
              01 <span>/ 26</span>
            </div>
          </section>

          {championshipWinner && (
            <section className="panel-inner winner-public-section" aria-label="Championship winners" style={{ maxWidth: "1100px", margin: "32px auto", padding: "28px", border: "1px solid rgba(190,155,75,.35)", borderRadius: "16px", background: "rgba(20,27,22,.92)" }}>
              <div className="panel-heading">
                <div>
                  <span className="section-kicker">THE 2026 PODIUM</span>
                  <h2>Championship Winners</h2>
                </div>
                <Trophy className="heading-icon" />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "14px" }}>
                <div className="stat-card"><span className="stat-label">CHAMPION</span><strong className="stat-value">{championshipWinner.champion_username}</strong><span className="stat-detail">1st place</span></div>
                <div className="stat-card"><span className="stat-label">RUNNER-UP</span><strong className="stat-value">{championshipWinner.runner_up_username}</strong><span className="stat-detail">2nd place</span></div>
                <div className="stat-card"><span className="stat-label">THIRD PLACE</span><strong className="stat-value">{championshipWinner.third_place_username}</strong><span className="stat-detail">3rd place</span></div>
              </div>
            </section>
          )}

          {tournamentArchives.length > 0 && (
            <section className="dashboard-panel" style={{ maxWidth: "1100px", margin: "32px auto", padding: "24px" }}>
              <div className="panel-inner">
                <span className="section-kicker">CHAMPIONSHIP HISTORY</span>
                <h2>Past Tournament Editions</h2>
                {tournamentArchives.map((archive) => (
                  <details key={archive.id} style={{ margin: "16px 0", padding: "14px", border: "1px solid var(--border)", borderRadius: "10px" }}>
                    <summary style={{ cursor: "pointer", fontWeight: 800 }}>
                      {archive.edition_name} · {new Date(archive.archived_at).toLocaleDateString()}
                    </summary>
                    <div style={{ overflowX: "auto", marginTop: "14px" }}>
                      <h3>Final League Table</h3>
                      <table>
                        <thead><tr><th>Pos</th><th>Player</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th></tr></thead>
                        <tbody>{(archive.snapshot?.standings || []).map((p) => (
                          <tr key={`${archive.id}-${p.position}`}><td>{p.position}</td><td>{p.username}</td><td>{p.played}</td><td>{p.won}</td><td>{p.drawn}</td><td>{p.lost}</td><td>{p.goalsFor}</td><td>{p.goalsAgainst}</td><td>{p.goalDifference}</td><td>{p.points}</td></tr>
                        ))}</tbody>
                      </table>
                      <h3 style={{ marginTop: "18px" }}>Podium</h3>
                      <p><strong>Champion:</strong> {archive.snapshot?.winner?.champion || "—"} · <strong>Runner-up:</strong> {archive.snapshot?.winner?.runnerUp || "—"} · <strong>Third:</strong> {archive.snapshot?.winner?.thirdPlace || "—"}</p>
                      <h3 style={{ marginTop: "18px" }}>Fixtures & Results</h3>
                      {(archive.snapshot?.fixtures || []).map((match) => (
                        <p key={`${archive.id}-match-${match.id}`}>
                          Round {match.round}: {match.homeUsername} {match.homeGoals ?? "—"} – {match.awayGoals ?? "—"} {match.awayUsername}
                        </p>
                      ))}
                      <h3 style={{ marginTop: "18px" }}>Top Scorers</h3>
                      {(archive.snapshot?.topScorers || []).map((scorer) => (
                        <p key={`${archive.id}-scorer-${scorer.position}`}>{scorer.position}. {scorer.name} — {scorer.goals} goals</p>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          )}

          <section
            className="visual-showcase"
            aria-label="Championship football gallery"
          >
            <div className="showcase-heading">
              <span className="section-kicker">
                THE GAME. THE ATMOSPHERE. THE GLORY.
              </span>
              <h2>BUILT FOR THE BIG MOMENTS.</h2>
            </div>

            <div className="showcase-grid">
              <figure className="showcase-card showcase-card-main">
                <img
                  src="/images/fc26-lineup.jpg"
                  alt="Football players lined up in a packed stadium"
                />
                <figcaption>
                  <span>01 / THE LINE-UP</span>
                  <strong>Every player has a shot at glory.</strong>
                </figcaption>
              </figure>

              <figure className="showcase-card">
                <img
                  src="/images/fc26-match-action.jpg"
                  alt="Players competing for the ball during a football match"
                />
                <figcaption>
                  <span>02 / MATCH DAY</span>
                  <strong>Every match matters.</strong>
                </figcaption>
              </figure>

              <figure className="showcase-card">
                <img
                  src="/images/fc26-team-moment.jpg"
                  alt="Football teammates together on the pitch"
                />
                <figcaption>
                  <span>03 / THE RIVALRY</span>
                  <strong>Make your moment count.</strong>
                </figcaption>
              </figure>
            </div>

            <div className="showcase-wide">
              <img
                src="/images/fc26-player-spotlight.jpg"
                alt="Football player under stadium lights"
              />
              <div>
                <span className="section-kicker">ONE TO WATCH</span>
                <strong>
                  YOUR NAME.
                  <br />
                  YOUR MOMENT.
                </strong>
              </div>
            </div>
          </section>

          <section className="access-section" id="access">
            <div className="access-copy">
              <span className="section-kicker">
                YOUR PLACE IN THE LINE-UP
              </span>

              <h2>
                {authMode === "signup"
                  ? "Claim your player slot."
                  : "Welcome back, player."}
              </h2>

              <p>
                {authMode === "signup"
                  ? "Create your account and we'll assign the next available player number automatically."
                  : "Log in with the username and password you used when signing up."}
              </p>

              <div className="access-points">
                <span>
                  <Shield size={16} /> One account per player slot
                </span>
                <span>
                  <Swords size={16} /> Fixtures and standings after login
                </span>
                <span>
                  <Crown size={16} /> Follow the race for the title
                </span>
              </div>
            </div>

            <form className="auth-card" onSubmit={handleAuth}>
              <div className="auth-card-top">
                <div className="auth-icon">
                  <LockKeyhole size={20} />
                </div>
                <span>
                  {loginType === "admin"
                    ? "ADMIN PORTAL / 2026"
                    : "PLAYER PORTAL / 2026"}
                </span>
              </div>

              <div className="auth-switch">
                <button
                  type="button"
                  onClick={() => {
                    setLoginType("player");
                    setAuthMode("signup");
                    setAuthError("");
                  }}
                >
                  Player access
                </button>
                {" · "}
                <button
                  type="button"
                  onClick={() => {
                    setLoginType("admin");
                    setAuthMode("login");
                    setAuthError("");
                  }}
                >
                  Admin access
                </button>
              </div>

              <h3>
                {loginType === "admin"
                  ? "Administrator login"
                  : authMode === "signup"
                    ? "Create account"
                    : "Player login"}
              </h3>

              <p>
                {authMode === "signup"
                  ? "Your username will appear on the league table and fixtures."
                  : "Access your championship dashboard."}
              </p>

              <label>
                {loginType === "admin" ? "Admin username" : "Username"}
                <input
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. JayKing"
                  maxLength={18}
                  required
                />
              </label>

              <label>
                Password
                <div className="password-wrap">
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      authMode === "signup"
                        ? "new-password"
                        : "current-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label="Show or hide password"
                  >
                    {showPassword ? (
                      <EyeOff size={17} />
                    ) : (
                      <Eye size={17} />
                    )}
                  </button>
                </div>
              </label>

              {authError && (
                <div className="auth-error" role="alert">
                  {authError}
                </div>
              )}

              <button
                className="primary-button auth-submit"
                disabled={authBusy}
              >
                {authBusy
                  ? "PLEASE WAIT..."
                  : loginType === "admin"
                    ? "Admin log in"
                    : authMode === "signup"
                      ? (
                          <>
                            <UserPlus size={17} /> Sign up & claim slot
                          </>
                        )
                      : "Log in to tournament"}
              </button>

              {loginType === "player" && (
                <div className="auth-switch">
                  {authMode === "signup"
                    ? "Already registered?"
                    : "First time here?"}
                  {" "}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode(
                        authMode === "signup" ? "login" : "signup"
                      );
                      setAuthError("");
                    }}
                  >
                    {authMode === "signup" ? "Log in" : "Create account"}
                  </button>
                </div>
              )}
            </form>
          </section>
        </main>
      ) : (
        <main className="dashboard">
          <section className="dashboard-hero">
            <div>
              <span className="eyebrow">
                <span className="live-dot" />
                {isAdmin ? "ADMIN DASHBOARD" : "PLAYER DASHBOARD"}
              </span>

              <h1>
                WELCOME, <span>{profile?.username || "PLAYER"}.</span>
              </h1>

              <p>
                {isAdmin
                  ? "Administrator overview. You can monitor the roster before the tournament minimum is reached."
                  : "Your tournament hub. Keep track of every fixture, result and step towards the trophy."}
              </p>
            </div>

            <div className="slot-card">
              <span>{isAdmin ? "ACCOUNT TYPE" : "YOUR PLAYER SLOT"}</span>
              <strong>
                {isAdmin
                  ? "ADMIN"
                  : profile
                    ? `PLAYER ${String(profile.slot).padStart(2, "0")}`
                    : "—"}
              </strong>
              <small>{profile?.username}</small>
            </div>
          </section>

          <section className="dashboard-stats">
            <StatCard
              icon={<Users />}
              label="PLAYERS REGISTERED"
              value={String(players.length)}
              detail="Available slots: 32"
            />
            <StatCard
              icon={<Swords />}
              label="TOTAL FIXTURES"
              value={String(totalMatches)}
              detail="Single round-robin"
            />
            <StatCard
              icon={<CalendarDays />}
              label="TOURNAMENT DATE"
              value="12 DEC"
              detail="2026 championship"
            />
            <StatCard
              icon={<Trophy />}
              label="CHAMPION"
              value={championshipWinner?.champion_username || "TBA"}
              detail={championshipWinner ? "2026 champion announced" : "The title is waiting"}
            />
          </section>

          {!canStart && (
            <div className="notice-panel">
              <Users size={18} />
              {isAdmin
                ? `Admin view is available. ${players.length} / 8 players registered; the tournament cannot start yet.`
                : `The tournament can officially start at 8 players. Currently ${players.length} / 8 registered.`}
            </div>
          )}

          {championshipWinner && (
            <section className="dashboard-panel" style={{ marginBottom: "22px" }}>
              <div className="panel-inner">
                <span className="section-kicker">THE 2026 PODIUM</span>
                <h2>Championship Winners</h2>
                <p><strong>Champion:</strong> {championshipWinner.champion_username} &nbsp; · &nbsp; <strong>Runner-up:</strong> {championshipWinner.runner_up_username} &nbsp; · &nbsp; <strong>Third:</strong> {championshipWinner.third_place_username}</p>
              </div>
            </section>
          )}

          {isAdmin && (
            <section className="dashboard-panel" style={{ marginBottom: "22px" }}>
              <div className="panel-inner">
                <div className="panel-heading">
                  <div>
                    <span className="section-kicker">FINAL LEAGUE STANDINGS</span>
                    <h2>Declare Championship Winners</h2>
                  </div>
                  <Crown className="heading-icon" />
                </div>
                <p className="demo-note">
                  {allFixturesConfirmed
                    ? "All fixtures are confirmed. The top three players in the league table are ready to be announced."
                    : `Confirm every fixture before declaring the winners. ${fixtures.filter((match) => match.status === "confirmed").length} of ${fixtures.length} results confirmed.`}
                </p>
                {standings.length >= 3 && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px", margin: "16px 0" }}>
                    {standings.slice(0, 3).map((player, index) => (
                      <div className="stat-card" key={player.id}>
                        <span className="stat-label">{["CHAMPION", "RUNNER-UP", "THIRD PLACE"][index]}</span>
                        <strong className="stat-value">{player.username}</strong>
                        <span className="stat-detail">{player.points} points · GD {player.gd}</span>
                      </div>
                    ))}
                  </div>
                )}
                <button className="primary-button" onClick={declareChampionshipWinner} disabled={winnerBusy || !allFixturesConfirmed || standings.length < 3}>
                  {winnerBusy ? "SAVING WINNERS..." : championshipWinner ? "Update winner announcement" : "Declare Champion & Podium"}
                </button>
                {winnerMessage && <div className="notice-panel" role="status" style={{ marginTop: "14px" }}>{winnerMessage}</div>}
                {championshipWinner && <p className="demo-note">A new declaration will replace the currently published podium.</p>}
              </div>
            </section>
          )}

          {isAdmin && (
            <section className="dashboard-panel" style={{ marginBottom: "22px" }}>
              <div className="panel-inner">
                <div className="panel-heading">
                  <div>
                    <span className="section-kicker">ADMINISTRATOR ONLY</span>
                    <h2>Tournament Management</h2>
                  </div>
                  <Shield className="heading-icon" />
                </div>
                <p className="demo-note">
                  Archive the completed edition before starting over. This permanently deletes all player accounts and profiles, but keeps both admin accounts and preserves the archived standings, fixtures, results, goalscorers and podium for public viewing.
                </p>
                <label style={{ display: "block", maxWidth: "420px", margin: "14px 0" }}>
                  Archive edition name
                  <input value={editionName} onChange={(event) => setEditionName(event.target.value)} maxLength={80} />
                </label>
                <button className="primary-button" onClick={archiveAndResetTournament} disabled={archiveBusy || !allFixturesConfirmed || !championshipWinner}>
                  {archiveBusy ? "ARCHIVING & RESETTING..." : "Archive Edition & Delete Player Accounts"}
                </button>
                {!allFixturesConfirmed && <p className="demo-note">All fixtures must have confirmed results first.</p>}
                {!championshipWinner && <p className="demo-note">Declare the podium before archiving.</p>}
                {archiveMessage && <div className="notice-panel" role="status" style={{ marginTop: "14px" }}>{archiveMessage}</div>}
              </div>
            </section>
          )}

          <section className="dashboard-panel">
            <div className="dashboard-tabs">
              <button
                className={activeTab === "table" ? "active" : ""}
                onClick={() => setActiveTab("table")}
              >
                League Table
              </button>
              <button
                className={activeTab === "fixtures" ? "active" : ""}
                onClick={() => setActiveTab("fixtures")}
              >
                Fixtures
              </button>
              <button
                className={activeTab === "scorers" ? "active" : ""}
                onClick={() => setActiveTab("scorers")}
              >
                Top Scorers
              </button>
              <button
                className={activeTab === "team" ? "active" : ""}
                onClick={() => setActiveTab("team")}
              >
                Team of Tournament
              </button>
            </div>

            {activeTab === "table" && (
              <div className="panel-inner">
                <div className="panel-heading">
                  <div>
                    <span className="section-kicker">
                      THE RACE FOR GLORY
                    </span>
                    <h2>League Table</h2>
                  </div>
                  <span className="status-tag">REGISTRATION OPEN</span>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>POS</th>
                        <th>PLAYER</th>
                        <th>P</th>
                        <th>W</th>
                        <th>D</th>
                        <th>L</th>
                        <th>GD</th>
                        <th>PTS</th>
                      </tr>
                    </thead>

                    <tbody>
                      {standings.map((player, index) => (
                        <tr key={player.id}>
                          <td className="position">
                            {String(index + 1).padStart(2, "0")}
                          </td>
                          <td className="player-name">
                            <span className="player-avatar">
                              {player.username.slice(0, 1).toUpperCase()}
                            </span>
                            {player.username}
                            {player.id === profile?.id && (
                              <span className="you-tag">YOU</span>
                            )}
                          </td>
                          <td>{player.played}</td>
                          <td>{player.won}</td>
                          <td>{player.drawn}</td>
                          <td>{player.lost}</td>
                          <td>{player.gd}</td>
                          <td className="points">{player.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <p className="demo-note">
                  {players.length === 0
                    ? "No players have registered yet."
                    : "Standings are calculated from confirmed match scores."}
                </p>
              </div>
            )}

            {activeTab === "fixtures" && (
              <div className="panel-inner">
                <div className="panel-heading">
                  <div>
                    <span className="section-kicker">
                      EVERY MATCH COUNTS
                    </span>
                    <h2>Full Fixture List</h2>
                  </div>
                  <CalendarDays className="heading-icon" />
                </div>

                {isAdmin && fixtures.length === 0 && (
                  <div className="admin-match-tools">
                    <button
                      className="primary-button"
                      onClick={generateAndSaveFixtures}
                      disabled={matchBusy || !canStart}
                    >
                      {matchBusy
                        ? "PLEASE WAIT..."
                        : "Generate & save official fixtures"}
                    </button>
                    <p>
                      {canStart
                        ? "Generate the round-robin schedule once registration is ready. It will then remain fixed."
                        : `You need ${MIN_PLAYERS}–${MAX_PLAYERS} players. Currently ${players.length} registered.`}
                    </p>
                  </div>
                )}

                <div className="fixture-tools">
                  <span>
                    {fixtures.length} MATCHES · {rounds.length} ROUNDS
                  </span>

                  <select
                    value={roundFilter}
                    onChange={(e) => setRoundFilter(e.target.value)}
                  >
                    <option value="all">All rounds</option>
                    {rounds.map((round) => (
                      <option key={round} value={round}>
                        Round {round}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="full-fixture-list">
                  {visibleFixtures.map((fixture) => (
                    <div className="full-fixture" key={fixture.id}>
                      <div className="round-label">
                        R{String(fixture.round).padStart(2, "0")}
                      </div>

                      <div className="fixture-team home-team">
                        {fixture.home.username}
                        <small>
                          PLAYER {String(fixture.home.slot).padStart(2, "0")}
                        </small>
                      </div>

                      <span className="versus">VS</span>

                      <div className="fixture-team away-team">
                        {fixture.away.username}
                        <small>
                          PLAYER {String(fixture.away.slot).padStart(2, "0")}
                        </small>
                      </div>

                      <span className="fixture-status">
                        {fixture.status === "confirmed"
                          ? `${fixture.home_goals} - ${fixture.away_goals}`
                          : "UPCOMING"}
                      </span>

                      {isAdmin && fixtures.length > 0 && (
                        <div className="admin-score-entry">
                          <input
                            aria-label={`Goals for ${fixture.home.username}`}
                            type="number"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={
                              scoreDrafts[fixture.id]?.home ??
                              (fixture.home_goals ?? "")
                            }
                            onChange={(e) =>
                              setScoreDrafts((old) => ({
                                ...old,
                                [fixture.id]: {
                                  ...old[fixture.id],
                                  home: e.target.value
                                }
                              }))
                            }
                          />

                          <span>:</span>

                          <input
                            aria-label={`Goals for ${fixture.away.username}`}
                            type="number"
                            min="0"
                            step="1"
                            placeholder="0"
                            value={
                              scoreDrafts[fixture.id]?.away ??
                              (fixture.away_goals ?? "")
                            }
                            onChange={(e) =>
                              setScoreDrafts((old) => ({
                                ...old,
                                [fixture.id]: {
                                  ...old[fixture.id],
                                  away: e.target.value
                                }
                              }))
                            }
                          />

                          <button
                            onClick={() => confirmMatchResult(fixture.id)}
                            disabled={matchBusy}
                          >
                            {fixture.status === "confirmed"
                              ? "Update result"
                              : "Confirm result"}
                          </button>
                        </div>
                      )}

                      <div className="match-goal-tools" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "14px", width: "100%", marginTop: "16px" }}>
                        {[{ key: "home", player: fixture.home }, { key: "away", player: fixture.away }].map((side) => (
                          <section key={side.key} className="goal-team-section" style={{ minWidth: 0, padding: "12px", border: "1px solid rgba(120,160,220,.25)", borderRadius: "12px" }}>
                            <h4 style={{ margin: "0 0 10px" }}>{side.player.username} — {goals.filter((g) => g.match_id === fixture.id && g.team_side === side.key).length} goals</h4>
                            <div className="recorded-goals">
                              {goals.filter((goal) => goal.match_id === fixture.id && (goal.team_side === side.key || (!goal.team_side && side.key === "home"))).map((goal) => (
                                <div className="recorded-goal" key={goal.id}>
                                  {isAdmin ? <>
                                    <input aria-label="Edit FC 26 goalscorer name" type="text" value={goal.scorer_name} onChange={(e) => setGoals((old) => old.map((item) => item.id === goal.id ? { ...item, scorer_name: e.target.value } : item))} onBlur={(e) => updateMatchGoal(goal.id, { scorer_name: e.target.value, minute: goal.minute ?? "", team_side: goal.team_side || side.key })} disabled={matchBusy} />
                                    <input aria-label="Edit goal minute" type="number" min="0" max="130" placeholder="Min" value={goal.minute ?? ""} onChange={(e) => setGoals((old) => old.map((item) => item.id === goal.id ? { ...item, minute: e.target.value } : item))} onBlur={(e) => updateMatchGoal(goal.id, { scorer_name: goal.scorer_name, minute: e.target.value, team_side: goal.team_side || side.key })} disabled={matchBusy} />
                                    <button type="button" onClick={() => deleteMatchGoal(goal.id)} disabled={matchBusy}>Delete</button>
                                  </> : <span>{goal.scorer_name}{goal.minute != null ? ` · ${goal.minute}'` : ""}</span>}
                                </div>
                              ))}
                            </div>
                            {isAdmin && <div className="add-goal-row" style={{ display: "grid", gap: "8px" }}>
                              <input aria-label={`${side.player.username} FC 26 goalscorer`} type="text" placeholder="Footballer (e.g. Yamal)" value={goalDrafts[fixture.id]?.[side.key]?.scorerName || ""} onChange={(e) => setGoalDrafts((old) => ({ ...old, [fixture.id]: { ...(old[fixture.id] || {}), [side.key]: { ...(old[fixture.id]?.[side.key] || {}), scorerName: e.target.value } } }))} />
                              <input aria-label="Goal minute" type="number" min="0" max="130" placeholder="Minute (optional)" value={goalDrafts[fixture.id]?.[side.key]?.minute ?? ""} onChange={(e) => setGoalDrafts((old) => ({ ...old, [fixture.id]: { ...(old[fixture.id] || {}), [side.key]: { ...(old[fixture.id]?.[side.key] || {}), minute: e.target.value } } }))} />
                              <button type="button" onClick={() => addMatchGoal(fixture.id, side.key)} disabled={matchBusy}>Add goal for {side.player.username}</button>
                            </div>}
                          </section>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {visibleFixtures.length === 0 && (
                  <p className="demo-note">
                    {fixtures.length === 0
                      ? "Official fixtures have not been generated yet."
                      : "There are no fixtures in this round."}
                  </p>
                )}

                {isAdmin && matchMessage && (
                  <div className="notice-panel">{matchMessage}</div>
                )}

                {isAdmin && fixtures.length > 0 && (
                  <p className="demo-note">
                    Only administrators can enter or edit scores. Confirmed
                    results immediately recalculate the league table.
                  </p>
                )}
              </div>
            )}

            {activeTab === "scorers" && (
              <div className="panel-inner">
                <div className="panel-heading">
                  <div>
                    <span className="section-kicker">GOLDEN BOOT RACE</span>
                    <h2>Top Scorers</h2>
                  </div>
                  <Goal className="heading-icon" />
                </div>

                {topScorers.length === 0 ? (
                  <div className="empty-award">
                    <div className="award-symbol">
                      <Goal size={28} />
                    </div>
                    <h3>The goal race starts soon.</h3>
                    <p>
                      Top scorers will appear here after the administrator records goals in the Fixtures section.
                    </p>
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>POS</th>
                          <th>PLAYER</th>
                          <th>GOALS</th>
                          <th>MATCHES SCORED IN</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topScorers.map((scorer, index) => (
                          <tr key={scorer.name.toLocaleLowerCase()}>
                            <td className="position">{String(index + 1).padStart(2, "0")}</td>
                            <td className="player-name">
                              <span className="player-avatar">{scorer.name.slice(0, 1).toUpperCase()}</span>
                              {scorer.name}
                            </td>
                            <td className="points">{scorer.goals}</td>
                            <td>{scorer.matchesScoredIn}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === "team" && (
              <div className="panel-inner">
                <div className="panel-heading">
                  <div>
                    <span className="section-kicker">
                      THE BEST OF THE BEST
                    </span>
                    <h2>Team of the Tournament</h2>
                  </div>
                  <Shield className="heading-icon" />
                </div>

                <div className="empty-award">
                  <div className="award-symbol">
                    <Crown size={28} />
                  </div>
                  <h3>Your dream team is waiting.</h3>
                  <p>
                    The Team of the Tournament will be announced after
                    player performances have been recorded and reviewed.
                  </p>
                </div>
              </div>
            )}
          </section>

          <footer className="dashboard-footer">
            <span>FUN FAIR CHAMPIONSHIP 26</span>
            <span>{TOURNAMENT_DATE}</span>
            <button onClick={handleLogout}>
              <LogOut size={14} /> Log out
            </button>
          </footer>
        </main>
      )}

      {!session && (
        <footer className="footer">
          <a href="#home" className="brand footer-brand">
            <div className="brand-icon">
              <Trophy size={20} />
            </div>
            <div>
              <strong>FUN FAIR</strong>
              <span>
                CHAMPIONSHIP <i>26</i>
              </span>
            </div>
          </a>

          <p>ONE GAME. ONE CHAMPION. © 2026 FUN FAIR CHAMPIONSHIP.</p>
          <a href="#home" className="back-top">
            BACK TO TOP ↑
          </a>
        </footer>
      )}

      {!supabase && (
        <div className="setup-banner">
          Setup required: add your Supabase project URL and anon key to the
          Vite environment file.
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, detail }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span className="stat-icon">{icon}</span>
        <ArrowUpRight size={16} className="stat-arrow" />
      </div>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      <span className="stat-detail">{detail}</span>
    </div>
  );
}

export default App;
