import Foundation
import SwiftUI
import WidgetKit
import UIKit

private let group = UserDefaults(suiteName: "group.it.molossolive.app")
private let gold = Color(red: 1, green: 0.85, blue: 0.55)
private var rome: Calendar {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(identifier: "Europe/Rome")!
    return cal
}
private func dateText(_ date: Date, _ pattern: String) -> String {
    let format = DateFormatter()
    format.locale = Locale(identifier: "it_IT")
    format.timeZone = rome.timeZone
    format.dateFormat = pattern
    return format.string(from: date)
}
private struct Incident: Decodable {
    let kind: String
    let minute: Int?
    let added: Int?
    let player: String?
}
private struct Report: Decodable {
    let phase: String?
    let events: [Incident]?
    let home, away: Int?
}
private struct Clock: Decodable { let phase: String? }
private struct Game: Decodable, Identifiable {
    let id, kickoff, home, away, status: String
    let home_score, away_score: Int?
    let commentary: Report?
    let clock: Clock?
    var start: Date {
        let parser = ISO8601DateFormatter()
        if let date = parser.date(from: kickoff) { return date }
        parser.formatOptions = [.withInternetDateTime,.withFractionalSeconds]
        return parser.date(from: kickoff) ?? .distantPast
    }
    var score: String {
        guard status != "scheduled", let a = home_score, let b = away_score else { return "VS" }
        return "\(a) – \(b)"
    }
    var scorer: String? {
        guard status != "scheduled", let report = commentary, report.home == home_score, report.away == away_score,
              let goal = report.events?.filter({ $0.kind == "goal" }).max(by: {
                  ($0.minute ?? 0) + ($0.added ?? 0) < ($1.minute ?? 0) + ($1.added ?? 0)
              }), let player = goal.player else { return nil }
        return (goal.minute.map { "\($0)′ · " } ?? "") + player
    }
    var label: String {
        if status == "finished" { return "FINALE" }
        if status == "scheduled" { return start > Date() ? "AL VIA" : "IN ATTESA" }
        switch clock?.phase ?? commentary?.phase {
        case "break": return "INTERVALLO"
        case "first": return "LIVE · 1° T"
        case "second": return "LIVE · 2° T"
        case "end": return "ATTESA FINALE"
        default: return "● LIVE"
        }
    }
}
private struct Team: Decodable {
    let team: String
    let season, position, points: Int
}
private enum Style: String, CaseIterable {
    case premium = "MolossoMatch"
    case heart = "MolossoHeart"
    case strip = "MolossoStrip"
    case table = "MolossoTable"
    case identity = "MolossoIdentity"
    var title: String {
        switch self {
        case .premium: return "Matchday Premium"
        case .heart: return "Cuore Molosso"
        case .strip: return "Live Strip"
        case .table: return "La nostra classifica"
        case .identity: return "Identità Rossonera"
        }
    }
}
private struct Entry: TimelineEntry {
    let date: Date
    let games: [Game]
    let teams: [Team]
    let updated: Date?
    var match: Game? {
        let valid = games.filter { $0.start != .distantPast }.sorted { $0.start < $1.start }
        if let playing = valid.last(where: { $0.status == "live" && (-900.0..<14400.0).contains(date.timeIntervalSince($0.start)) }) { return playing }
        if let waiting = valid.last(where: { $0.status == "scheduled" && (0.0..<14400.0).contains(date.timeIntervalSince($0.start)) }) { return waiting }
        let next = valid.first { $0.status == "scheduled" && $0.start > date }
        let last = valid.last { $0.status == "finished" && $0.start <= date }
        if let last, date.timeIntervalSince(last.start) < 43200, (next?.start.timeIntervalSince(date) ?? 99999) > 5400 { return last }
        return next ?? last
    }
    var league: [Team] {
        let season = teams.filter { $0.team == "Nocerina" }.map { $0.season }.max()
        let rows = teams.filter { $0.season == season }.sorted { $0.position < $1.position }
        guard let i = rows.firstIndex(where: { $0.team == "Nocerina" }) else { return [] }
        return Array(rows.dropFirst(max(0, min(i - 2, rows.count - 5))).prefix(5))
    }
    var form: String {
        guard let season = league.first?.season else { return "" }
        return games.filter { $0.id.hasPrefix("d-\(season)-") && $0.status == "finished" }
            .sorted { $0.start < $1.start }.suffix(5).map { game in
                let diff = ((game.home_score ?? 0) - (game.away_score ?? 0)) * (game.home == "Nocerina" ? 1 : -1)
                return diff > 0 ? "V" : diff < 0 ? "S" : "P"
            }.joined(separator: "  ")
    }
}
private struct Provider: TimelineProvider {
    let style: Style
    func placeholder(in context: Context) -> Entry {
        let game = Game(id: "example", kickoff: ISO8601DateFormatter().string(from: Date().addingTimeInterval(7800)),
                        home: "Nocerina", away: "Francavilla", status: "scheduled", home_score: nil,
                        away_score: nil, commentary: nil, clock: nil)
        let teams = ["Martina","Brindisi","Nocerina","Nardò","Turris"].enumerated().map {
            Team(team: $0.element, season: 2026, position: $0.offset + 9, points: 24 - $0.offset)
        }
        return Entry(date: Date(), games: [game], teams: teams, updated: nil)
    }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : cached())
    }
    private func rows<T: Decodable>(_ name: String) -> [T] {
        guard let json = group?.string(forKey: name) else { return [] }
        return (try? JSONDecoder().decode([T].self, from: Data(json.utf8))) ?? []
    }
    private func cached() -> Entry {
        let key = style == .table ? "teamsDate" : "gamesDate"
        return Entry(date: Date(), games: rows("games"), teams: rows("teams"), updated: group?.object(forKey: key) as? Date)
    }
    private func refresh<T: Decodable>(_ key: String, _ path: String, _ type: T.Type, ttl: TimeInterval) async {
        let now = Date()
        if let stamp = group?.object(forKey: key + "Date") as? Date, now.timeIntervalSince(stamp) < ttl { return }
        guard let base = Bundle.main.object(forInfoDictionaryKey:"ClubURL") as? String, base.hasPrefix("https://"),
              let credential = Bundle.main.object(forInfoDictionaryKey:"ClubKey") as? String,
              let url = URL(string: base + "/rest/v1/" + path) else { return }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 6)
        request.setValue(credential, forHTTPHeaderField: "apikey")
        if !credential.hasPrefix("sb_publishable_") { request.setValue("Bearer " + credential, forHTTPHeaderField:"Authorization") }
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200, data.count < 512000,
              let list = try? JSONDecoder().decode([T].self, from: data), !list.isEmpty,
              (group?.object(forKey: key + "Date") as? Date ?? .distantPast) <= now else { return }
        group?.set(String(decoding: data, as: UTF8.self), forKey: key)
        group?.set(now, forKey: key + "Date")
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        Task {
            await refresh("games","matches?select=id,kickoff,home,away,home_score,away_score,status,commentary,clock:desk-%3Eclock&order=kickoff.desc&limit=100",Game.self,ttl:60)
            if style == .table {
                await refresh("teams","standings?select=season,team,points,position&order=season.desc,position.asc&limit=100",Team.self,ttl:900)
            }
            let entry = cached()
            var entries = [entry]
            var next = entry.date.addingTimeInterval(1800)
            if let game = entry.match {
                let seconds = game.start.timeIntervalSince(entry.date)
                if game.status == "live" || (game.status == "scheduled" && seconds < 5400) {
                    next = entry.date.addingTimeInterval(300)
                }
                if game.status == "scheduled" && seconds > 0 && game.start <= next {
                    next = game.start.addingTimeInterval(1)
                    entries.append(Entry(date: game.start, games: entry.games, teams: entry.teams, updated: entry.updated))
                }
            }
            completion(Timeline(entries: entries, policy: .after(next)))
        }
    }
}
private struct Board: View {
    let entry: Entry
    let style: Style
    private var day: Int { rome.ordinality(of: .day, in: .year, for: entry.date) ?? 0 }
    private var theme: Int { group?.integer(forKey: "theme") ?? 0 }

    private func image(_ file: String, _ ext: String) -> Image {
        guard let path = Bundle.main.path(forResource: file, ofType: ext),
              let ui = UIImage(contentsOfFile: path) else { return Image(systemName: "shield.fill") }
        return Image(uiImage: ui)
    }

    private var backdrop: some View {
        ZStack {
            if theme == 1 { Color.black }
            else if theme == 2 {
                LinearGradient(colors: [Color(red:0.34,green:0.21,blue:0.12),.black], startPoint:.topLeading,endPoint:.bottomTrailing)
            } else if style == .premium || style == .identity {
                image(style == .premium ? "stadium" : ["stands","stadium","sunset"][day % 3], "jpg")
                    .resizable().scaledToFill()
                LinearGradient(colors:[.black.opacity(0.7),.black.opacity(0.42),.black.opacity(0.85)],startPoint:.top,endPoint:.bottom)
            } else {
                LinearGradient(colors:[Color(red:0.58,green:0.05,blue:0.16),.black],startPoint:.topLeading,endPoint:.bottomTrailing)
            }
        }
    }

    private func badge(_ club: String, size: CGFloat) -> some View {
        let slug = club.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier:"it_IT"))
            .lowercased().replacingOccurrences(of:"[^a-z0-9]+",with:"-",options:.regularExpression)
        return image(slug == "real-normanna" ? "puteoli-real-normanna" : slug,"png")
            .resizable().scaledToFit().frame(width:size,height:size).accessibilityLabel(club)
    }

    @ViewBuilder private func score(_ game: Game) -> some View {
        if game.status == "scheduled" && game.start > entry.date {
            Text(game.start, style: .timer)
                .monospacedDigit().font(.system(size:20,weight:.bold,design:.rounded))
                .multilineTextAlignment(.center).foregroundColor(gold)
        } else {
            Text(game.score).font(.system(size:28,weight:.heavy,design:.rounded)).foregroundColor(gold)
        }
    }

    private func team(_ name:String) -> some View {
        VStack(spacing:3) {
            badge(name,size:style == .strip ? 36 : 50)
            Text(style == .strip ? String(name.uppercased().prefix(3)) : name).font(.caption.bold())
        }.frame(maxWidth:.infinity)
    }

    private var updated: String {
        guard let stamp=entry.updated else { return "MolossoLive" }
        return "Agg. " + dateText(stamp,"dd/MM HH:mm")
    }
    private var ranking: some View {
        VStack(spacing:1) {
            HStack { Text("GIRONE H"); Spacer(); Text("PT") }.foregroundColor(gold)
            if entry.league.isEmpty { Text("Apri per la classifica").frame(maxHeight:.infinity) }
            ForEach(entry.league, id: \.position) { row in
                HStack(spacing:6) {
                    Text("\(row.position)").frame(width:22)
                    badge(row.team,size:14)
                    Text(row.team)
                    Spacer()
                    Text("\(row.points)").padding(.trailing,4)
                }.frame(maxHeight:.infinity).background(row.team == "Nocerina" ? Color.red.opacity(0.68) : .clear)
            }
            HStack { Text(updated); Spacer(); Text(entry.form).foregroundColor(gold) }
        }.font(.system(size:11,weight:.bold))
    }

    private var identity: some View {
        let lines = ["Ovunque tu sia, il San Francesco è casa tua.","Ogni trasferta comincia da Nocera.",
                     "Due colori, tutte le domeniche della mia vita.","Porto Nocera con me, anche lontano da qui.",
                     "La prima volta in curva non si scorda mai.","La domenica ha il colore della tua sciarpa.",
                     "Il rumore più bello è il boato della Sud."]
        return VStack(alignment:.leading,spacing:6) {
            HStack { Text("MOLOSSO LIVE").italic(); Spacer(); Text(dateText(entry.date,"EEE dd MMM").uppercased()) }
            HStack {
                Text(lines[day % lines.count]).font(.title3.bold().italic()).lineLimit(3)
                Spacer()
                badge("Nocerina",size:49)
            }.frame(maxHeight:.infinity)
            if let game=entry.match {
                Text(game.home+" · "+game.away+"   "+(game.status=="scheduled" ? dateText(game.start,"dd/MM HH:mm") : game.score)).foregroundColor(gold)
            }
        }.font(.caption.bold())
    }

    @ViewBuilder private var content: some View {
        if style == .identity { identity }
        else if style == .table { ranking }
        else if let game = entry.match {
            if style == .heart {
                VStack(spacing:5) {
                    Text(game.label).font(.caption2.bold()).foregroundColor(gold)
                    badge("Nocerina",size:56)
                    score(game)
                    Text(game.home+" · "+game.away).font(.caption2.bold())
                }
            } else {
                VStack(spacing:5) {
                    HStack {
                        Text(style == .strip ? "LIVE STRIP" : "MOLOSSO LIVE").italic()
                        Spacer()
                        Text(game.label).padding(.horizontal,7).padding(.vertical,3)
                            .background(game.status=="live" ? Color.red.opacity(0.8) : Color.black.opacity(0.42),in:Capsule())
                    }.font(.caption.bold())
                    HStack(spacing:4) {
                        team(game.home)
                        VStack(spacing:4) {
                            score(game)
                            Text(dateText(game.start,"EEE dd MMM · HH:mm").uppercased()).font(.caption2.bold())
                            if let name=game.scorer { Text(name).foregroundColor(gold).font(.caption2.bold()) }
                        }.frame(maxWidth:.infinity)
                        team(game.away)
                    }.frame(maxHeight:.infinity)
                    HStack {
                        Text(updated)
                        Spacer()
                        if style == .premium {
                            if game.status=="finished" { Link("Pagelle ›",destination:URL(string:"molossolive:///pagelle")!) }
                            else if (-5400.0..<14400.0).contains(entry.date.timeIntervalSince(game.start)) {
                                Link("Radio ›",destination:URL(string:"molossolive:///radio")!)
                            } else { Link("Calendario ›",destination:URL(string:"molossolive:///campionato?vista=calendario")!) }
                        }
                    }.font(.caption2.bold()).foregroundColor(gold)
                }
            }
        } else {
            VStack { badge("Nocerina",size:48); Text("Apri MolossoLive").font(.caption.bold()) }
        }
    }

    private var destination: URL? {
        if style == .table { return URL(string:"molossolive:///campionato?vista=classifica") }
        if let game = entry.match, style != .identity { return URL(string:"molossolive:///partita?id="+game.id) }
        return URL(string:"molossolive:///")
    }

    var body: some View {
        let board = content.lineLimit(1).minimumScaleFactor(0.62).foregroundColor(.white)
            .frame(maxWidth:.infinity,maxHeight:.infinity).widgetURL(destination)
        if #available(iOS 17.0, *) {
            board.containerBackground(for:.widget) { backdrop }
        } else {
            board.padding(10).background(backdrop).clipped()
        }
    }
}

private protocol WidgetVariant {
    static var style: Style { get }
}
private enum MatchdayVariant: WidgetVariant { static let style = Style.premium }
private enum HeartVariant: WidgetVariant { static let style = Style.heart }
private enum StripVariant: WidgetVariant { static let style = Style.strip }
private enum TableVariant: WidgetVariant { static let style = Style.table }
private enum IdentityVariant: WidgetVariant { static let style = Style.identity }

private struct SupporterWidget<Variant: WidgetVariant>: Widget {
    private var style: Style { Variant.style }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind:style.rawValue,provider:Provider(style:style)) { entry in
            Board(entry:entry,style:style)
        }
        .configurationDisplayName(style.title)
        .description("La Nocerina sulla schermata Home di iPhone.")
        .supportedFamilies(style == .heart ? [.systemSmall] : [.systemMedium])
    }
}

@main
struct MolossoWidgets: WidgetBundle {
    var body: some Widget {
        SupporterWidget<MatchdayVariant>()
        SupporterWidget<HeartVariant>()
        SupporterWidget<StripVariant>()
        SupporterWidget<TableVariant>()
        SupporterWidget<IdentityVariant>()
    }
}
