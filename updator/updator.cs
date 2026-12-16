// updator: installs, updates and removes the dota-statusline pane and its Claude Code hooks.
// Build: updator\build.cmd  (uses the C# compiler that ships with Windows, no SDK needed).
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

static class Updator
{
    const string Marker = "dota/hook.js";          // identifies hook entries this tool owns
    static bool dry;
    static string home, claudeDir, dotaDir, settingsPath, srcRoot;

    // event -> state written by hook.js; matcher is optional
    static readonly string[][] Hooks = {
        new[] { "UserPromptSubmit", "working", null },
        new[] { "PreToolUse",       "tool",    null },
        new[] { "PostToolUse",      "working", null },
        new[] { "PermissionRequest","permission", null },
        new[] { "Stop",             "idle",    null },
        new[] { "Notification",     "permission", "permission_prompt" },
    };

    static int Main(string[] args)
    {
        string cmd = args.Length > 0 ? args[0].ToLowerInvariant() : "";
        string srcArg = null, homeArg = null;
        for (int i = 1; i < args.Length; i++)
        {
            if (args[i] == "--dry-run") dry = true;
            else if (args[i] == "--src" && i + 1 < args.Length) srcArg = args[++i];
            else if (args[i] == "--home" && i + 1 < args.Length) homeArg = args[++i];
            else { Console.Error.WriteLine("unknown argument: " + args[i]); return Usage(); }
        }
        if (cmd != "install" && cmd != "update" && cmd != "uninstall") return Usage();

        home = homeArg ?? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        claudeDir = Path.Combine(home, ".claude");
        dotaDir = Path.Combine(claudeDir, "dota");
        settingsPath = Path.Combine(claudeDir, "settings.json");

        try
        {
            if (cmd == "uninstall") return Uninstall();
            srcRoot = FindSource(srcArg);
            if (srcRoot == null)
            {
                Console.Error.WriteLine("Cannot find the project files (src\\pane.js). Run updator.exe from the project's bin folder, or pass --src <project folder>.");
                return 2;
            }
            return Install(cmd);
        }
        catch (Exception e)
        {
            Console.Error.WriteLine("failed: " + e.Message);
            return 1;
        }
    }

    static int Usage()
    {
        Console.WriteLine("usage: updator <install|update|uninstall> [--src <project folder>] [--home <user folder>] [--dry-run]");
        Console.WriteLine("  install    copy the pane, hook and sprites to ~/.claude/dota and add the hooks to settings.json");
        Console.WriteLine("  update     same as install: refreshes the copies and rewrites only our hook entries");
        Console.WriteLine("  uninstall  remove our hook entries and delete ~/.claude/dota");
        Console.WriteLine("  --dry-run  show what would change and write nothing");
        return 64;
    }

    static string FindSource(string arg)
    {
        if (arg != null) return File.Exists(Path.Combine(arg, "src", "pane.js")) ? Path.GetFullPath(arg) : null;
        string d = AppDomain.CurrentDomain.BaseDirectory;
        for (int i = 0; i < 4 && d != null; i++, d = Path.GetDirectoryName(d.TrimEnd('\\', '/')))
            if (File.Exists(Path.Combine(d, "src", "pane.js"))) return d;
        return null;
    }

    static void Log(string s) { Console.WriteLine((dry ? "[dry-run] " : "") + s); }

    // ---------- install / update ----------
    static int Install(string verb)
    {
        bool existed = Directory.Exists(dotaDir);
        if (verb == "update" && !existed) Log("not installed yet, doing a fresh install");

        // 1. files
        Directory.CreateDirectory(claudeDir);
        if (!dry) Directory.CreateDirectory(dotaDir);
        CopyFile(Path.Combine(srcRoot, "src", "pane.js"), Path.Combine(dotaDir, "pane.js"));
        CopyFile(Path.Combine(srcRoot, "src", "hook.js"), Path.Combine(dotaDir, "hook.js"));
        MirrorDir(Path.Combine(srcRoot, "sprites"), Path.Combine(dotaDir, "sprites"));

        // 2. hooks
        string hookPath = Path.Combine(dotaDir, "hook.js").Replace('\\', '/');
        var settings = LoadSettings();
        var hooks = GetHooks(settings, true);
        RemoveOurs(hooks);
        foreach (var h in Hooks)
        {
            var inner = new Dictionary<string, object>();
            inner["type"] = "command";
            inner["command"] = "node \"" + hookPath + "\" " + h[1];
            inner["async"] = true;
            var entry = new Dictionary<string, object>();
            if (h[2] != null) entry["matcher"] = h[2];
            entry["hooks"] = new ArrayList { inner };
            ArrayList list;
            if (!hooks.ContainsKey(h[0]) || !(hooks[h[0]] is ArrayList)) { list = new ArrayList(); hooks[h[0]] = list; }
            else list = (ArrayList)hooks[h[0]];
            list.Add(entry);
        }
        SaveSettings(settings);
        Log("hooks: " + Hooks.Length + " entries written to " + settingsPath);

        if (!NodeOnPath()) Console.WriteLine("warning: 'node' was not found on PATH. The hooks and the pane need Node.js.");
        Console.WriteLine();
        Console.WriteLine((existed ? "Updated." : "Installed.") + " Run the pane in a tall terminal (26+ rows):");
        Console.WriteLine("  node \"" + Path.Combine(dotaDir, "pane.js") + "\"");
        return 0;
    }

    // ---------- uninstall ----------
    static int Uninstall()
    {
        if (File.Exists(settingsPath))
        {
            var settings = LoadSettings();
            var hooks = GetHooks(settings, false);
            if (hooks != null && RemoveOurs(hooks) > 0)
            {
                if (hooks.Count == 0) settings.Remove("hooks");
                SaveSettings(settings);
                Log("removed our hook entries from " + settingsPath);
            }
            else Log("no dota hook entries found in settings.json");
        }
        if (Directory.Exists(dotaDir))
        {
            if (!dry) Directory.Delete(dotaDir, true);
            Log("deleted " + dotaDir);
        }
        else Log("nothing to delete at " + dotaDir);
        Console.WriteLine("Uninstalled. Backups named settings.json.bak-dota-* are left in " + claudeDir + ".");
        return 0;
    }

    // ---------- file helpers ----------
    static void CopyFile(string from, string to)
    {
        if (!File.Exists(from)) throw new FileNotFoundException("missing source file: " + from);
        if (File.Exists(to) && BytesEqual(from, to)) return;
        if (!dry) File.Copy(from, to, true);
        Log("copied " + Path.GetFileName(from) + " -> " + to);
    }

    static bool BytesEqual(string a, string b)
    {
        byte[] x = File.ReadAllBytes(a), y = File.ReadAllBytes(b);
        if (x.Length != y.Length) return false;
        for (int i = 0; i < x.Length; i++) if (x[i] != y[i]) return false;
        return true;
    }

    // make dst match src (files and folders); only ever touches dst
    static void MirrorDir(string src, string dst)
    {
        if (!Directory.Exists(src)) throw new DirectoryNotFoundException("missing source folder: " + src);
        if (!dry) Directory.CreateDirectory(dst);
        var want = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var f in Directory.GetFiles(src, "*", SearchOption.AllDirectories))
        {
            string rel = f.Substring(src.Length).TrimStart('\\', '/');
            want.Add(rel);
            string to = Path.Combine(dst, rel);
            if (!dry) Directory.CreateDirectory(Path.GetDirectoryName(to));
            CopyFile(f, to);
        }
        if (!Directory.Exists(dst)) return;
        foreach (var f in Directory.GetFiles(dst, "*", SearchOption.AllDirectories))
        {
            string rel = f.Substring(dst.Length).TrimStart('\\', '/');
            if (want.Contains(rel)) continue;
            if (!dry) File.Delete(f);
            Log("removed stale " + rel);
        }
        if (dry) return;
        foreach (var d in Directory.GetDirectories(dst, "*", SearchOption.AllDirectories))   // drop folders left empty
            if (Directory.Exists(d) && Directory.GetFileSystemEntries(d).Length == 0) { Directory.Delete(d); Log("removed empty folder " + d.Substring(dst.Length).TrimStart('\\', '/')); }
    }

    static bool NodeOnPath()
    {
        try
        {
            var p = Process.Start(new ProcessStartInfo("node", "--version") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true });
            p.WaitForExit(5000);
            return p.ExitCode == 0;
        }
        catch { return false; }
    }

    // ---------- settings.json ----------
    static Dictionary<string, object> LoadSettings()
    {
        if (!File.Exists(settingsPath)) return new Dictionary<string, object>();
        string text = File.ReadAllText(settingsPath, Encoding.UTF8);
        if (text.Trim().Length == 0) return new Dictionary<string, object>();
        var js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue, RecursionLimit = 200 };
        var obj = js.DeserializeObject(text) as Dictionary<string, object>;
        if (obj == null) throw new Exception("settings.json is not a JSON object; not touching it");
        Normalize(obj);
        return obj;
    }

    // JavaScriptSerializer yields object[] for arrays: make them ArrayList so we can edit them
    static object Normalize(object o)
    {
        var d = o as Dictionary<string, object>;
        if (d != null)
        {
            var keys = new List<string>(d.Keys);
            foreach (var k in keys) d[k] = Normalize(d[k]);
            return d;
        }
        var a = o as object[];
        if (a != null)
        {
            var l = new ArrayList();
            foreach (var x in a) l.Add(Normalize(x));
            return l;
        }
        var al = o as ArrayList;
        if (al != null) { for (int i = 0; i < al.Count; i++) al[i] = Normalize(al[i]); return al; }
        return o;
    }

    static Dictionary<string, object> GetHooks(Dictionary<string, object> settings, bool create)
    {
        object h;
        if (settings.TryGetValue("hooks", out h) && h is Dictionary<string, object>) return (Dictionary<string, object>)h;
        if (!create) return null;
        var d = new Dictionary<string, object>();
        settings["hooks"] = d;
        return d;
    }

    // delete every hook command that points at our hook.js; prune entries and events left empty. Returns count removed.
    static int RemoveOurs(Dictionary<string, object> hooks)
    {
        int removed = 0;
        foreach (var ev in new List<string>(hooks.Keys))
        {
            var list = hooks[ev] as ArrayList;
            if (list == null) continue;
            for (int i = list.Count - 1; i >= 0; i--)
            {
                var entry = list[i] as Dictionary<string, object>;
                object innerObj;
                if (entry == null || !entry.TryGetValue("hooks", out innerObj)) continue;
                var inner = innerObj as ArrayList;
                if (inner == null) continue;
                for (int j = inner.Count - 1; j >= 0; j--)
                {
                    var hk = inner[j] as Dictionary<string, object>;
                    object c;
                    if (hk != null && hk.TryGetValue("command", out c) && c is string &&
                        ((string)c).Replace('\\', '/').Contains(Marker)) { inner.RemoveAt(j); removed++; }
                }
                if (inner.Count == 0) list.RemoveAt(i);
            }
            if (list.Count == 0) hooks.Remove(ev);
        }
        return removed;
    }

    static void SaveSettings(Dictionary<string, object> settings)
    {
        if (dry) return;
        if (File.Exists(settingsPath))
        {
            string stamp = settingsPath + ".bak-dota-" + DateTime.Now.ToString("yyyyMMdd-HHmmss");
            string bak = stamp;
            for (int n = 2; File.Exists(bak); n++) bak = stamp + "-" + n;
            File.Copy(settingsPath, bak, false);
            Log("backup: " + bak);
        }
        var sb = new StringBuilder();
        Write(sb, settings, 0);
        sb.Append('\n');
        string tmp = settingsPath + ".tmp-dota";
        File.WriteAllText(tmp, sb.ToString(), new UTF8Encoding(false));
        // re-parse what we wrote so a bug here can never leave a broken settings.json
        new JavaScriptSerializer { MaxJsonLength = int.MaxValue }.DeserializeObject(File.ReadAllText(tmp, Encoding.UTF8));
        if (File.Exists(settingsPath)) File.Delete(settingsPath);
        File.Move(tmp, settingsPath);
    }

    // ---------- JSON writer (2-space indent, keeps key order) ----------
    static void Write(StringBuilder sb, object o, int ind)
    {
        if (o == null) { sb.Append("null"); return; }
        if (o is string) { Str(sb, (string)o); return; }
        if (o is bool) { sb.Append((bool)o ? "true" : "false"); return; }
        var d = o as Dictionary<string, object>;
        if (d != null)
        {
            if (d.Count == 0) { sb.Append("{}"); return; }
            sb.Append("{\n");
            int n = 0;
            foreach (var kv in d)
            {
                sb.Append(' ', (ind + 1) * 2); Str(sb, kv.Key); sb.Append(": "); Write(sb, kv.Value, ind + 1);
                sb.Append(++n < d.Count ? ",\n" : "\n");
            }
            sb.Append(' ', ind * 2).Append('}');
            return;
        }
        var l = o as IList;
        if (l != null)
        {
            if (l.Count == 0) { sb.Append("[]"); return; }
            sb.Append("[\n");
            for (int i = 0; i < l.Count; i++)
            {
                sb.Append(' ', (ind + 1) * 2); Write(sb, l[i], ind + 1);
                sb.Append(i + 1 < l.Count ? ",\n" : "\n");
            }
            sb.Append(' ', ind * 2).Append(']');
            return;
        }
        if (o is IFormattable) { sb.Append(((IFormattable)o).ToString(null, CultureInfo.InvariantCulture)); return; }
        Str(sb, o.ToString());
    }

    static void Str(StringBuilder sb, string s)
    {
        sb.Append('"');
        foreach (char c in s)
        {
            switch (c)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                case '\b': sb.Append("\\b"); break;
                case '\f': sb.Append("\\f"); break;
                default:
                    if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
                    else sb.Append(c);
                    break;
            }
        }
        sb.Append('"');
    }
}
