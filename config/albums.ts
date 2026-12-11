export type AlbumId = 'works' | 'arsenal' | 'notes' | 'off-duty' | 'samples'

export type TrackLayout = 'article' | 'report' | 'showcase' | 'skill' | 'sample'

export interface ChapterMeta {
  id: string
  title: string
  description: string
}

export interface AlbumMeta {
  id: AlbumId
  trackNumber: string
  title: string
  englishTitle: string
  role: string
  linerNotes: string
  group: 'primary' | 'crate'
  accentTone: 'green' | 'gold' | 'purple'
  badgeClass?: string
  accentColor: string
  vinylLabelColor: string
  defaultCover: string
  defaultLayout: TrackLayout
  chapters: readonly ChapterMeta[]
}

export const ALBUMS: readonly AlbumMeta[] = [
  {
    id: 'works',
    trackNumber: 'DISC 01',
    title: '作品集',
    englishTitle: 'Works',
    role: '证明产出与审美',
    linerNotes: '把已经落地、仍在迭代或正在实验的交互作品刻成一张张独立封套，留下截图、原型思路与可访问的地址。',
    group: 'primary',
    accentTone: 'green',
    accentColor: '#2E8A66',
    vinylLabelColor: '#2E8A66',
    defaultCover: '/covers/works-default.svg',
    defaultLayout: 'showcase',
    chapters: [
      { id: 'launched', title: '上线项目', description: '已发布并持续运行的工程与产品作品。' },
      { id: 'experiments', title: '交互与审美实验', description: '围绕视觉语言、动效与界面秩序的原型探索。' },
      { id: 'wip', title: '立项与原型 (WIP)', description: '尚未定稿但已有明确方向与阶段产出的进行中项目。' },
    ],
  },
  {
    id: 'arsenal',
    trackNumber: 'DISC 02',
    title: '装备库',
    englishTitle: 'Arsenal',
    role: '展示 AI 生产力体系',
    linerNotes: '记录自研 Skill、Agent 插件与日常协作范式。私有工具只展露名片、用途与边界，绝不泄露源码细节。',
    group: 'primary',
    accentTone: 'gold',
    accentColor: '#E3A81C',
    vinylLabelColor: '#E3A81C',
    defaultCover: '/covers/arsenal-default.svg',
    defaultLayout: 'skill',
    chapters: [
      { id: 'skills', title: '自研 Skill', description: '可跨项目、跨 Agent 复用的标准化指令与工具包。' },
      { id: 'plugins', title: 'Agent 专属插件', description: '面向特定编码或创作环境的扩展插件与连接器。' },
      { id: 'workflows', title: '工作流与协作范式', description: '人机分工、审查防线与跨端协同的固定打法。' },
    ],
  },
  {
    id: 'notes',
    trackNumber: 'DISC 03',
    title: '技术手记',
    englishTitle: 'Notes',
    role: '沉淀工程与认知',
    linerNotes: '面向跨 Agent 检索与个人复盘的主力专辑。工程长文与 Agent 四段式述职在此分轨收录、彼此互证。',
    group: 'primary',
    accentTone: 'purple',
    accentColor: '#7A53AD',
    vinylLabelColor: '#7A53AD',
    defaultCover: '/covers/notes-default.svg',
    defaultLayout: 'article',
    chapters: [
      { id: 'engineering', title: '工程与架构', description: '系统拆分、边界设计与稳定性工程实践。' },
      { id: 'ai-practice', title: 'AI 工具与实践', description: 'Agent 工作流编排、上下文管理与检索经验。' },
      { id: 'algorithms', title: '算法与组件', description: '关键算法推导、交互组件封装与细节拆解。' },
      { id: 'agent-reports', title: 'Agent 述职', description: '由 AI Agent 提交、经本人审阅通过的四段式实战结案报告。' },
    ],
  },
  {
    id: 'off-duty',
    trackNumber: 'DISC 04',
    title: '场外',
    englishTitle: 'Off-Duty',
    role: '展示代码之外的人格',
    linerNotes: '离开终端与浏览器后的体能训练、阶段性里程碑与日常随想，保持生活节律与专注力。',
    group: 'primary',
    accentTone: 'gold',
    badgeClass: 'zp-badge-brown',
    accentColor: '#8B5E34',
    vinylLabelColor: '#8B5E34',
    defaultCover: '/covers/off-duty-default.svg',
    defaultLayout: 'article',
    chapters: [
      { id: 'training', title: '训练与体能', description: '力量训练记录、体能周期与恢复观察。' },
      { id: 'life-notes', title: '兴趣与随想', description: '阅读、音乐、设计审美与生活碎片。' },
    ],
  },
  {
    id: 'samples',
    trackNumber: 'CRATE +1',
    title: '采样箱',
    englishTitle: 'Samples',
    role: '承接外部灵感与参考',
    linerNotes: '尚未完全消化但值得留档的开源仓库、好文摘录与视觉交互参考，用两三句说明收藏理由并串联相关曲目。',
    group: 'crate',
    accentTone: 'purple',
    badgeClass: 'zp-badge-rust',
    accentColor: '#B0492A',
    vinylLabelColor: '#B0492A',
    defaultCover: '/covers/samples-default.svg',
    defaultLayout: 'sample',
    chapters: [
      { id: 'repos', title: '开源仓库', description: '架构优雅或设计巧妙的开源项目采样。' },
      { id: 'readings', title: '好文摘录', description: '值得反复回看的技术文章与观点切片。' },
      { id: 'visual-refs', title: '视觉与交互参考', description: '配色、版式、动效与组件体系参考样本。' },
    ],
  },
] as const

export function getAlbum(albumId: string): AlbumMeta | undefined {
  return ALBUMS.find((album) => album.id === albumId)
}

export function getChapter(albumId: string, chapterId: string): ChapterMeta | undefined {
  return getAlbum(albumId)?.chapters.find((chapter) => chapter.id === chapterId)
}

export function isValidAlbumChapter(albumId: string, chapterId: string): boolean {
  return Boolean(getChapter(albumId, chapterId))
}

export function normalizeTrackPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/\\/g, '/')
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`
}
