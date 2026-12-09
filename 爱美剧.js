/*
 * 爱美剧 aimeiju.org —— DRPY2 单源 JS 规则
 * 分类 / 二级筛选 / 首页推荐 / 详情 / 播放（含多线路自动择优）
 *
 * 依据：drpy2 核心 categoryParse 的模板渲染逻辑（url 内 fyfilter → filter_url，再 jinja2 渲染
 *       {{fl.x}}），以及本地实测抓取的分类页、搜索页、详情页、播放页。
 *
 * ── 站点 12 段定长地址（11 个短横线，段位逐项实测）──
 *   /vodshow/{分类}-{地区}-{排序}-{剧情}-{语言}-{空}-{空}-{空}-{页码}-{空}-{空}-{年份}.html
 *   段位      1      2     3     4     5                            9            12
 *   实测依据：
 *     /vodshow/1-大陆----------.html      → 地区=第 2 段
 *     /vodshow/2--time---------.html      → 排序=第 3 段（time/hits/score）
 *     /vodshow/2---谍战--------.html      → 剧情=第 4 段
 *     筛选面板「语言」链接                → 语言=第 5 段
 *     /vodshow/2--------2---.html         → 页码=第 9 段
 *     /vodshow/2-----------2026.html      → 年份=第 12 段
 *   搜索 /vodsearch/{关键词}----------{页码}---.html
 *   详情 /voddetail/{id}.html    播放 /vodplay/{id}-{线路sid}-{集数}.html
 *
 * ── 二级筛选 ──
 *   选项与站点真实筛选面板逐项一致：剧情 51 项、地区 23 项、年份 32 项、语言 18 项、
 *   排序（最新 time / 最热 hits / 评分 score）。电影分类面板含「语言」行，其余分类为
 *   剧情 / 地区 / 年份 / 排序；每行均预置「全部」，默认值走 filter_def，全部为默认时
 *   地址还原成 /vodshow/{分类}--------1---.html（与站点原地址逐字符一致）。
 *
 * ── 页面结构（实测）──
 *   列表 article.film-card > a.poster-link[href] + img[src] + span.film-state + h3>a（每页 36 条）
 *   搜索同上（每页 24 条）
 *   详情线路 .amj-source-options a（名称在内层 span.amj-source-name），共 23 条
 *   剧集面板 .module-list.tab-list 共 23 个，与线路顺序严格一一对应；集链接 .module-play-list-link
 *   播放 <script id="amj-player-data"> 内 JSON：encrypt=4 时 url 是凭据，需 POST token 到
 *        /amj-play.php 换址；encrypt=0 时 url 本身即 m3u8 直链。
 *
 * ── 播放：多线路自动择优 ──
 *   默认线路（sid 19 等加密线路）换址失败时，自动改用同剧其它线路地址重试（最多 3 条），
 *   成功即用；全部失败才退回嗅探。
 *
 * ── 防无限请求 ──
 *   列表/搜索按地址缓存 5 分钟；首页推荐缓存 5 分钟；播放换址按地址缓存。
 *   解析异常只返回空数组、不抛异常；越界页站点返回 0 条，客户端自然停止翻页。
 */

/* ---------- 一级 / 搜索：读 .film-card，带 5 分钟缓存 ---------- */
var AMJ_LIST = 'js:VODS=(' + (function () {
    var C = rule._mj || (rule._mj = {});
    var key = 'L' + input;
    if (C[key] && (Date.now() - C[key].t) < 300000) { return C[key].d; }
    var out = [];
    try {
        var html = getHtml(input);
        if (html) {
            var its = pdfa(html, '.film-card');
            for (var i = 0; i < its.length; i++) {
                var it = its[i];
                var name = pdfh(it, 'h3 a&&Text');
                var link = pdfh(it, '.poster-link&&href');
                if (!name || !link) { continue; }
                var pic = '';
                try { pic = String(pd(it, 'img&&src', input)).replace(/&amp;/g, '&'); } catch (e) { pic = ''; }
                var rem = '';
                try { rem = pdfh(it, '.film-state&&Text'); } catch (e) { rem = ''; }
                out.push({ vod_id: link, vod_name: name, vod_pic: pic, vod_remarks: rem });
            }
        }
    } catch (e) {}
    C[key] = { t: Date.now(), d: out };
    return out;
}).toString() + ')();';

/* ---------- 首页推荐：首页卡片 → 今日更新 → 分类最新页，逐级兜底，保证有内容 ---------- */
var AMJ_HOME = 'js:VODS=(' + (function () {
    var C = rule._mh || (rule._mh = {});
    if (C.__d && (Date.now() - C.__t) < 300000) { return C.__d; }
    function grab(u) {
        var out = [];
        if (!u) { return out; }
        var html = '';
        try { html = getHtml(u); } catch (e) { return out; }
        if (!html) { return out; }
        var its = [];
        try { its = pdfa(html, '.film-card'); } catch (e) { return out; }
        if (!its || !its.length) { return out; }
        for (var i = 0; i < its.length; i++) {
            var it = its[i];
            var name = '', link = '';
            try { name = pdfh(it, 'h3 a&&Text'); } catch (e) {}
            try { link = pdfh(it, '.poster-link&&href'); } catch (e) {}
            if (!name || !link) { continue; }
            var pic = '', rem = '';
            try { pic = String(pd(it, 'img&&src', u)).replace(/&amp;/g, '&'); } catch (e) {}
            try { rem = pdfh(it, '.film-state&&Text'); } catch (e) {}
            out.push({ vod_id: link, vod_name: name, vod_pic: pic, vod_remarks: rem });
            if (out.length >= 12) { break; }
        }
        return out;
    }
    var HS = (typeof HOST !== 'undefined' && HOST) ? HOST : 'https://aimeiju.org';
    var out = [];
    var urls = [input, HS + '/label/today.html', HS + '/vodshow/1--------1---.html', HS + '/vodshow/2--------1---.html'];
    for (var k = 0; k < urls.length; k++) { out = grab(urls[k]); if (out.length) { break; } }
    C.__d = out; C.__t = Date.now();
    return out;
}).toString() + ')();';

/* ---------- 播放解析：直链线路 / 加密线路分流 + 同剧多线路自动择优，按地址缓存 ---------- */
var AMJ_LAZY = 'js:if(typeof input==="string"){input=(' + (function () {
    var HOST = (typeof rule !== 'undefined' && rule.host) ? rule.host : 'https://aimeiju.org';
    var REF = HOST + '/';
    var C = rule._mp || (rule._mp = {});
    if (C[input]) { return C[input]; }

    /* 解析一个播放页：取 amj-player-data，加密线路换址，直链线路直取 */
    function resolve(u) {
        try {
            var html = getHtml(u);
            if (!html) { return null; }
            var i = html.indexOf('amj-player-data');
            if (i < 0) { return null; }
            var s = html.indexOf('>', i) + 1;
            var e = html.indexOf('</scr' + 'ipt>', s);
            var j = JSON.parse(html.substring(s, e));
            var v = String(j.url || '').replace(/\\\//g, '/');
            if (String(j.encrypt) === '4') {
                var rs = post(HOST + '/amj-play.php', {
                    headers: { 'Referer': u, 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: 'token=' + encodeURIComponent(v)
                });
                var r = JSON.parse(rs);
                if (r && r.url) {
                    return { parse: 0, url: String(r.url).replace(/\\\//g, '/'), header: { 'Referer': REF } };
                }
                return null;
            }
            if (v.indexOf('http') === 0) {
                return { parse: 0, url: v, header: { 'Referer': REF } };
            }
        } catch (e) {}
        return null;
    }

    var out = resolve(input);

    /* 默认线路拿不到地址 → 换同剧其它线路重试（最多 3 条，优先较易直连的线路） */
    if (!out) {
        var m = String(input).match(/vodplay\/(\d+)-(\d+)-(\d+)\.html/);
        if (m) {
            var vid = m[1], cur = m[2], ep = m[3];
            var sids = (rule._src && rule._src[vid]) || [2, 4, 7, 13, 9, 10, 12, 11, 1, 3, 5, 6, 8, 19, 20, 21, 22, 23, 24];
            var tried = 0;
            for (var k = 0; k < sids.length && tried < 3; k++) {
                if (String(sids[k]) === cur) { continue; }
                tried++;
                var r2 = resolve(HOST + '/vodplay/' + vid + '-' + sids[k] + '-' + ep + '.html');
                if (r2) { out = r2; break; }
            }
        }
    }

    if (!out) { out = { parse: 1, url: input, header: { 'Referer': REF } }; }
    C[input] = out;
    return out;
}).toString() + ')()}';

/* ---------- 二级筛选选项：与站点筛选面板逐项一致（合并电影 + 连续剧两个实测面板）---------- */
var AMJ_TYPE = [
    { n: '全部', v: '' }, { n: 'Netflix', v: 'Netflix' }, { n: '仙侠', v: '仙侠' },
    { n: '剧情', v: '剧情' }, { n: '科幻', v: '科幻' }, { n: '动作', v: '动作' },
    { n: '喜剧', v: '喜剧' }, { n: '爱情', v: '爱情' }, { n: '冒险', v: '冒险' },
    { n: '儿童', v: '儿童' }, { n: '歌舞', v: '歌舞' }, { n: '音乐', v: '音乐' },
    { n: '奇幻', v: '奇幻' }, { n: '动画', v: '动画' }, { n: '恐怖', v: '恐怖' },
    { n: '惊悚', v: '惊悚' }, { n: '丧尸', v: '丧尸' }, { n: '战争', v: '战争' },
    { n: '传记', v: '传记' }, { n: '纪录', v: '纪录' }, { n: '犯罪', v: '犯罪' },
    { n: '悬疑', v: '悬疑' }, { n: '西部', v: '西部' }, { n: '灾难', v: '灾难' },
    { n: '古装', v: '古装' }, { n: '武侠', v: '武侠' }, { n: '家庭', v: '家庭' },
    { n: '短片', v: '短片' }, { n: '校园', v: '校园' }, { n: '文艺', v: '文艺' },
    { n: '运动', v: '运动' }, { n: '青春', v: '青春' }, { n: '同性', v: '同性' },
    { n: '励志', v: '励志' }, { n: '人性', v: '人性' }, { n: '美食', v: '美食' },
    { n: '女性', v: '女性' }, { n: '治愈', v: '治愈' }, { n: '历史', v: '历史' },
    { n: '真人秀', v: '真人秀' }, { n: '脱口秀', v: '脱口秀' }, { n: '短剧', v: '短剧' },
    { n: '穿越', v: '穿越' }, { n: '言情', v: '言情' }, { n: '偶像', v: '偶像' },
    { n: '都市', v: '都市' }, { n: '军旅', v: '军旅' }, { n: '谍战', v: '谍战' },
    { n: '罪案', v: '罪案' }, { n: '宫廷', v: '宫廷' }, { n: '记录', v: '记录' }
];
var AMJ_AREA = [
    { n: '全部', v: '' }, { n: '大陆', v: '大陆' }, { n: '香港', v: '香港' },
    { n: '台湾', v: '台湾' }, { n: '美国', v: '美国' }, { n: '日本', v: '日本' },
    { n: '韩国', v: '韩国' }, { n: '英国', v: '英国' }, { n: '法国', v: '法国' },
    { n: '德国', v: '德国' }, { n: '印度', v: '印度' }, { n: '泰国', v: '泰国' },
    { n: '丹麦', v: '丹麦' }, { n: '瑞典', v: '瑞典' }, { n: '巴西', v: '巴西' },
    { n: '加拿大', v: '加拿大' }, { n: '俄罗斯', v: '俄罗斯' }, { n: '意大利', v: '意大利' },
    { n: '比利时', v: '比利时' }, { n: '爱尔兰', v: '爱尔兰' }, { n: '西班牙', v: '西班牙' },
    { n: '澳大利亚', v: '澳大利亚' }, { n: '其他', v: '其他' }
];
var AMJ_YEAR = [
    { n: '全部', v: '' }, { n: '2026', v: '2026' }, { n: '2025', v: '2025' },
    { n: '2024', v: '2024' }, { n: '2023', v: '2023' }, { n: '2022', v: '2022' },
    { n: '2021', v: '2021' }, { n: '2020', v: '2020' }, { n: '2019', v: '2019' },
    { n: '2018', v: '2018' }, { n: '2017', v: '2017' }, { n: '2016', v: '2016' },
    { n: '2015', v: '2015' }, { n: '2014', v: '2014' }, { n: '2013', v: '2013' },
    { n: '2012', v: '2012' }, { n: '2011', v: '2011' }, { n: '2010', v: '2010' },
    { n: '2009', v: '2009' }, { n: '2008', v: '2008' }, { n: '2007', v: '2007' },
    { n: '2006', v: '2006' }, { n: '2005', v: '2005' }, { n: '2004', v: '2004' },
    { n: '2003', v: '2003' }, { n: '2002', v: '2002' }, { n: '2001', v: '2001' },
    { n: '2000', v: '2000' }, { n: '90年代', v: '90年代' }, { n: '80年代', v: '80年代' },
    { n: '70年代', v: '70年代' }, { n: '更早', v: '更早' }
];
var AMJ_LANG = [
    { n: '全部', v: '' }, { n: '英语', v: '英语' }, { n: '法语', v: '法语' },
    { n: '国语', v: '国语' }, { n: '粤语', v: '粤语' }, { n: '日语', v: '日语' },
    { n: '韩语', v: '韩语' }, { n: '泰语', v: '泰语' }, { n: '德语', v: '德语' },
    { n: '俄语', v: '俄语' }, { n: '闽南语', v: '闽南语' }, { n: '丹麦语', v: '丹麦语' },
    { n: '波兰语', v: '波兰语' }, { n: '瑞典语', v: '瑞典语' }, { n: '印地语', v: '印地语' },
    { n: '挪威语', v: '挪威语' }, { n: '意大利语', v: '意大利语' }, { n: '西班牙语', v: '西班牙语' }
];
var AMJ_ORDER = [
    { n: '默认', v: '' }, { n: '最新', v: 'time' },
    { n: '最热', v: 'hits' }, { n: '评分', v: 'score' }
];

/* 筛选行：电影面板含「语言」，其余分类为 剧情 / 地区 / 年份 / 排序 */
var AMJ_G_TYPE = { key: 'type', name: '剧情', value: AMJ_TYPE };
var AMJ_G_AREA = { key: 'area', name: '地区', value: AMJ_AREA };
var AMJ_G_YEAR = { key: 'year', name: '年份', value: AMJ_YEAR };
var AMJ_G_LANG = { key: 'lang', name: '语言', value: AMJ_LANG };
var AMJ_G_ORDER = { key: 'order', name: '排序', value: AMJ_ORDER };

var AMJ_FILTER = {
    '1': [AMJ_G_TYPE, AMJ_G_AREA, AMJ_G_YEAR, AMJ_G_LANG, AMJ_G_ORDER],   /* 电影：带语言 */
    '2': [AMJ_G_TYPE, AMJ_G_AREA, AMJ_G_YEAR, AMJ_G_ORDER],               /* 连续剧 */
    '126': [AMJ_G_TYPE, AMJ_G_AREA, AMJ_G_YEAR, AMJ_G_ORDER],             /* 短剧 */
    '4': [AMJ_G_TYPE, AMJ_G_AREA, AMJ_G_YEAR, AMJ_G_ORDER],               /* 动漫 */
    '3': [AMJ_G_TYPE, AMJ_G_AREA, AMJ_G_YEAR, AMJ_G_ORDER]                /* 综艺 */
};

/* 每个分类的默认筛选值：保证 {{fl.x}} 渲染时键一定存在，全默认时地址还原为原地址 */
var AMJ_FILTER_DEF = {};
['1', '2', '126', '4', '3'].forEach(function (id) {
    AMJ_FILTER_DEF[id] = { area: '', order: '', type: '', lang: '', year: '' };
});

var rule = {
    title: '爱美剧',
    host: 'https://aimeiju.org',
    homeUrl: '/',

    /*
     * fyfilter 覆盖第 2~5 段（地区/排序/剧情/语言），fypage 落第 9 段，年份单独占第 12 段。
     * 实测：全部默认 + 第 1 页 → /vodshow/{分类}--------1---.html（与站点原地址逐字符一致）
     */
    url: '/vodshow/fyclass-fyfilter----fypage---{{fl.year}}.html',
    filter_url: '{{fl.area}}-{{fl.order}}-{{fl.type}}-{{fl.lang}}',
    searchUrl: '/vodsearch/**----------fypage---.html',
    searchable: 2,
    quickSearch: 0,
    filterable: 1,
    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        'Referer': 'https://aimeiju.org/'
    },
    class_name: '电影&连续剧&短剧&动漫&综艺',
    class_url: '1&2&126&4&3',

    /* 图片地址若残留 HTML 实体，兜底还原一次 */
    图片替换: '&amp;=>&',

    /* 二级筛选：选项与站点面板一致，每个分类带默认值 */
    filter: AMJ_FILTER,
    filter_def: AMJ_FILTER_DEF,

    /* 首页「推荐 / 最近更新」 */
    推荐: AMJ_HOME,

    /* 列表与搜索共用同一解析 */
    一级: AMJ_LIST,
    搜索: AMJ_LIST,

    /* 详情：标题 / 海报 / 简介 / 线路（23 条，与面板同序）/ 剧集 */
    二级: {
        title: '.pk-detail-heading h1&&Text;.pk-meta&&Text',
        img: '.pk-detail-poster&&src',
        desc: 'dl&&Text',
        content: '.pk-synopsis&&Text',
        tabs: '.amj-source-options a',
        tab_text: '.amj-source-name&&Text',
        lists: '.module-list.tab-list:eq(#id) .module-play-list-link',
        list_text: 'a&&Text',
        list_url: 'a&&href'
    },
    play_parse: true,
    lazy: AMJ_LAZY
};
