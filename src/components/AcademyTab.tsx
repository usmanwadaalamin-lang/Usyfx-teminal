import React, { useState } from 'react';
import { MapPin, PlayCircle, TrendingUp } from 'lucide-react';
import { DISCLAIMER_TEXT, Lang, UI_COPY } from '../lib/i18n';
import { AcademySpotItem, CourseItem, SignalItem } from '../types';
import { AcademyMap } from './AcademyMap';

interface Props {
  lang: Lang;
  courses: CourseItem[];
  signals: SignalItem[];
  spots: AcademySpotItem[];
}

export const AcademyTab: React.FC<Props> = ({
  lang,
  courses,
  signals,
  spots,
}) => {
  const t = UI_COPY[lang].academy;
  const [subTab, setSubTab] = useState<'courses' | 'signals' | 'hubs'>('courses');
  const [category, setCategory] = useState<string>('all');
  const [activeCourse, setActiveCourse] = useState<CourseItem | null>(null);
  const [selectedSpot, setSelectedSpot] = useState<AcademySpotItem | null>(spots[0] || null);

  const filteredCourses =
    category === 'all' ? courses : courses.filter((c) => c.category === category);

  return (
    <div className="space-y-5 pb-6">
      {/* Editorial Academy Hero */}
      <section className="relative rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-900">
        <img
          src="/src/assets/images/usy_fx_academy_hero_1797495998746.jpg"
          alt="Usy FX Academy Trading Studio"
          referrerPolicy="no-referrer"
          className="w-full h-44 sm:h-52 object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/65 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-4 space-y-1">
          <h2 className="text-xl font-bold text-white">{t.title}</h2>
          <p className="text-xs sm:text-sm text-zinc-300">{t.subtitle}</p>
        </div>
      </section>

      {/* Section Segmented Control */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
        <button
          type="button"
          onClick={() => setSubTab('courses')}
          className={`flex-1 min-h-[42px] rounded-lg text-xs font-semibold transition whitespace-nowrap ${
            subTab === 'courses' ? 'bg-[#089981] text-white' : 'text-zinc-300 hover:text-white'
          }`}
        >
          {t.coursesTab}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('signals')}
          className={`flex-1 min-h-[42px] rounded-lg text-xs font-semibold transition whitespace-nowrap ${
            subTab === 'signals' ? 'bg-[#089981] text-white' : 'text-zinc-300 hover:text-white'
          }`}
        >
          {t.signalsTab}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('hubs')}
          className={`flex-1 min-h-[42px] rounded-lg text-xs font-semibold transition whitespace-nowrap ${
            subTab === 'hubs' ? 'bg-[#089981] text-white' : 'text-zinc-300 hover:text-white'
          }`}
        >
          {t.hubsTab}
        </button>
      </div>

      {/* Courses View (All lessons open freely without paid API keys) */}
      {subTab === 'courses' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {[
              { id: 'all', label: lang === 'ha' ? 'Duka' : 'All' },
              { id: 'basics', label: lang === 'ha' ? 'Farko' : 'Basics' },
              { id: 'technical', label: lang === 'ha' ? 'Jadawali' : 'Technical' },
              { id: 'risk', label: lang === 'ha' ? 'Kiyaye Asara' : 'Risk Mgmt' },
              { id: 'vip_strategy', label: lang === 'ha' ? 'Dabarun Kasuwa' : 'Pro Setups' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap transition ${
                  category === cat.id
                    ? 'bg-zinc-100 text-slate-950'
                    : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {activeCourse && (
            <div className="rounded-2xl border border-[#089981]/50 bg-[#0A0D12] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">
                    {lang === 'ha' ? activeCourse.titleHa : activeCourse.title}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {activeCourse.level} · {activeCourse.duration}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCourse(null)}
                  className="min-h-[36px] px-3 rounded-lg bg-zinc-800 text-xs text-zinc-200 hover:bg-zinc-700"
                >
                  {lang === 'ha' ? 'Rufe' : 'Close'}
                </button>
              </div>
              {activeCourse.youtubeId ? (
                <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                  <iframe
                    title={activeCourse.title}
                    src={`https://www.youtube.com/embed/${encodeURIComponent(activeCourse.youtubeId)}?rel=0`}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : null}
              <p className="text-sm text-zinc-300 leading-relaxed">
                {lang === 'ha' ? activeCourse.descriptionHa : activeCourse.description}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredCourses.map((course) => (
              <article
                key={course.id}
                className="rounded-2xl border border-zinc-800 bg-[#0A0D12] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <p className="text-xs text-zinc-400">
                    {course.level} · {course.duration}
                  </p>
                  <h3 className="text-base font-semibold text-white">
                    {lang === 'ha' ? course.titleHa : course.title}
                  </h3>
                  <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2">
                    {lang === 'ha' ? course.descriptionHa : course.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveCourse(course)}
                  className="min-h-[44px] w-full rounded-xl bg-zinc-800 text-white text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#089981] transition"
                >
                  <PlayCircle className="w-4 h-4" />
                  <span>{t.watchLesson}</span>
                </button>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* Educational Signals / Trade Ideas View */}
      {subTab === 'signals' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {signals.map((sig) => (
            <article
              key={sig.id}
              className="rounded-2xl border border-zinc-800 bg-[#0A0D12] p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp
                    className={`w-4 h-4 ${sig.direction === 'BUY' ? 'text-[#089981]' : 'text-[#F23645]'}`}
                  />
                  <span className="text-base font-bold text-white">{sig.pair}</span>
                  <span
                    className={`text-xs font-semibold ${
                      sig.direction === 'BUY' ? 'text-[#089981]' : 'text-[#F23645]'
                    }`}
                  >
                    {sig.direction}
                  </span>
                </div>
                <span className="text-xs text-zinc-400 font-mono">
                  {sig.timeframe} · {sig.status.toUpperCase()}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums rounded-xl bg-black p-2.5">
                <div>
                  <span className="block text-[10px] text-zinc-400">Entry</span>
                  <span className="text-white">{sig.entryPrice}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-zinc-400">SL</span>
                  <span className="text-[#F23645]">{sig.stopLoss}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-zinc-400">TP</span>
                  <span className="text-[#089981]">{sig.takeProfit}</span>
                </div>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                {lang === 'ha' ? sig.analysisHa : sig.analysis}
              </p>
            </article>
          ))}
        </div>
      )}

      {/* Physical Training Hubs Map (Leaflet + OpenStreetMap) */}
      {subTab === 'hubs' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-zinc-800 bg-[#0A0D12] overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
            <div className="md:col-span-5">
              <img
                src="/src/assets/images/academy_hub_kano_1797495997543.jpg"
                alt="Usy FX Academy Kano Hub"
                referrerPolicy="no-referrer"
                className="w-full h-40 md:h-full object-cover"
              />
            </div>
            <div className="md:col-span-7 p-4 flex flex-col justify-center space-y-1">
              <h3 className="text-base font-bold text-white">{t.hubsTab}</h3>
              <p className="text-xs text-zinc-300 leading-relaxed">{t.hubsSubtitle}</p>
            </div>
          </div>

          <AcademyMap
            spots={spots}
            selectedSpotId={selectedSpot?.id || null}
            onSelectSpot={setSelectedSpot}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {spots.map((spot) => {
              const active = selectedSpot?.id === spot.id;
              return (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => setSelectedSpot(spot)}
                  className={`text-left rounded-xl border p-3.5 transition space-y-1 ${
                    active
                      ? 'border-amber-400/70 bg-zinc-800/80'
                      : 'border-zinc-800 bg-[#0A0D12] hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[#089981] text-xs font-semibold">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{spot.city}</span>
                  </div>
                  <p className="text-sm font-semibold text-white">{spot.name}</p>
                  <p className="text-xs text-zinc-400">{spot.address}</p>
                  <p className="text-[11px] text-amber-300">{spot.schedule}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-xs text-zinc-500 text-center px-2">{DISCLAIMER_TEXT[lang]}</p>
    </div>
  );
};
