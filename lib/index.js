import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// src/shared/hanoi.ts
/** 最少步解：从 A 柱借助 B 柱移到 C 柱，共 2^n - 1 步；盘号 1 最小、n 最大。 */
function hanoiMoves(count) {
	if (!Number.isInteger(count) || count < 1 || count > 8) throw RangeError("disks must be 1–8");
	const moves = [];
	const solve = (k, from, to, aux) => {
		if (k <= 0) return;
		solve(k - 1, from, aux, to);
		moves.push({
			disk: k,
			from,
			to
		});
		solve(k - 1, aux, to, from);
	};
	solve(count, "A", "C", "B");
	return moves;
}
// src/shared/revision.ts
function validRevision(value) {
	if (!value || typeof value !== "object" || Array.isArray(value)) return false;
	const r = value;
	return Object.keys(r).length === 2 && typeof r.token === "string" && /^[a-zA-Z0-9_-]{8}$/.test(r.token) && Number.isSafeInteger(r.baseVersion) && r.baseVersion >= 1 && r.baseVersion <= 999999999;
}
const marker = (id, r) => "【图表 " + id + " · v" + r.baseVersion + " · " + r.token + "】";
function sharedRevision(text, id) {
	const pattern = /^【图表 ([A-Za-z0-9_-]{1,48}) · v([1-9]\d{0,8}) · ([A-Za-z0-9_-]{8})】[ \t]*\r?$/gm;
	const m = pattern.exec(text);
	if (!m || m[1] !== id || pattern.exec(text)) return;
	return {
		baseVersion: Number(m[2]),
		token: m[3]
	};
}
// src/shared/protocol.ts
const ID_RE = /^[A-Za-z_][A-Za-z0-9_]{0,15}$/;
const EXPR_RE = /^[A-Za-z0-9_+\-*/^().&|!\s]{1,120}$/;
const LABEL_RE = /^[\p{L}\p{N}\p{M}\s_\-=.:/()℃°%±+]{1,24}$/u;
const MAX_WIDGET_BYTES = 8e3;
function fail(error) {
	return {
		ok: false,
		error
	};
}
function isObj(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function str(v, max = 80) {
	return typeof v === "string" && v.length <= max ? v : null;
}
function num(v) {
	if (typeof v === "string") {
		const text = v.trim();
		if (!/^-?\d+(?:\.\d*)?$/.test(text)) return null;
		v = Number(text);
	}
	return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function plotExpression(v) {
	if (typeof v === "number" && Number.isFinite(v)) return String(v).replace(/e\+?/, "*10^");
	return str(v, 120);
}
function plotNumber(n, digits = 4) {
	if (n === null || !Number.isFinite(n)) return "未定义";
	if (n === 0) return "0";
	if (Math.abs(n) >= 1e7 || Math.abs(n) < 10 ** -digits) return n.toExponential(2);
	return String(+n.toFixed(digits));
}
const plotValue = (n) => plotNumber(n, Math.abs(n ?? 0) >= 100 ? 2 : 4);
function sliderStep(raw, min, max) {
	const step = raw === void 0 ? (max - min) / 100 : num(raw);
	if (min === -Math.PI && max === Math.PI && step === Math.PI / 100) return Number(`${Math.PI}e-2`);
	return step !== null && Number.isFinite(step) && step > 0 ? step : null;
}
function checkKeys(obj, allowed, at) {
	for (const k of Object.keys(obj)) if (!allowed.includes(k)) return `${at}: 未知字段 "${k}"`;
	return null;
}
function pin(v, side, i, at) {
	if (!isObj(v)) return `${at}[${i}]: 不是对象`;
	const e = checkKeys(v, [
		"label",
		"value",
		"side",
		"kind"
	], `${at}[${i}]`);
	if (e) return e;
	const label = str(v.label, 12);
	if (label === null || !LABEL_RE.test(label)) return `${at}[${i}].label 非法`;
	if (v.value !== 0 && v.value !== 1) return `${at}[${i}].value 必须是 0 或 1`;
	let kind = "input";
	if (v.kind !== void 0) {
		if (v.kind === "input" || v.kind === "output" || v.kind === "power") kind = v.kind;
		else return `${at}[${i}].kind 非法`;
	}
	if (v.side !== void 0 && v.side !== side) return `${at}[${i}].side 必须是 "${side}"（由位置决定）`;
	return {
		label,
		value: v.value,
		side,
		kind
	};
}
/** 读取可选的画布尺寸（模型自己决定卡片多大）。 */
function readCanvas(raw) {
	const out = {};
	for (const [key, min, max] of [[
		"width",
		240,
		900
	], [
		"height",
		160,
		900
	]]) {
		const v = raw[key];
		if (v === void 0) continue;
		if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) return null;
		out[key] = Math.round(v);
	}
	return out;
}
function validateWidget(raw) {
	const text = JSON.stringify(raw);
	if (text === void 0 || text.length > 8e3) return fail(`规格超过 ${MAX_WIDGET_BYTES} 字节`);
	if (!isObj(raw)) return fail("根节点必须是对象");
	const type = raw.type;
	if (type === "math") {
		const e = checkKeys(raw, [
			"type",
			"title",
			"latex",
			"tex",
			"display"
		], "math");
		if (e) return fail(e);
		const latex = typeof raw.latex === "string" ? raw.latex : typeof raw.tex === "string" ? raw.tex : void 0;
		if (latex === void 0 || latex.length === 0 || latex.length > 2e3) return fail("math.latex 需要 1–2000 字符");
		const title = raw.title === void 0 ? void 0 : typeof raw.title === "string" && raw.title.length <= 120 ? raw.title : null;
		if (title === null) return fail("math.title 需要 ≤120 字符");
		const display = raw.display === void 0 ? true : typeof raw.display === "boolean" ? raw.display : null;
		if (display === null) return fail("math.display 必须是布尔");
		return {
			ok: true,
			widget: {
				type: "math",
				title,
				latex,
				display
			}
		};
	}
	if (type === "circuit") {
		const e = checkKeys(raw, [
			"type",
			"title",
			"chip",
			"inputs",
			"outputs",
			"logic",
			"action"
		], "circuit");
		if (e) return fail(e);
		const chip = str(raw.chip, 16);
		if (chip === null || !LABEL_RE.test(chip)) return fail("circuit.chip 非法（1–16 字符）");
		const title = raw.title === void 0 ? void 0 : str(raw.title, 40);
		if (title === null) return fail("circuit.title 过长");
		if (!Array.isArray(raw.inputs) || raw.inputs.length < 1 || raw.inputs.length > 12) return fail("circuit.inputs 需要 1–12 个引脚");
		if (!Array.isArray(raw.outputs) || raw.outputs.length < 1 || raw.outputs.length > 6) return fail("circuit.outputs 需要 1–6 个引脚");
		const inputs = [];
		for (let i = 0; i < raw.inputs.length; i++) {
			const p = pin(raw.inputs[i], "left", i, "circuit.inputs");
			if (typeof p === "string") return fail(p);
			inputs.push(p);
		}
		const outputs = [];
		for (let i = 0; i < raw.outputs.length; i++) {
			const p = pin(raw.outputs[i], "right", i, "circuit.outputs");
			if (typeof p === "string") return fail(p);
			outputs.push(p);
		}
		if (!isObj(raw.logic)) return fail("circuit.logic 必须是对象");
		const le = checkKeys(raw.logic, ["kind", "expr"], "circuit.logic");
		if (le) return fail(le);
		let logic;
		if (raw.logic.kind === "mux") logic = { kind: "mux" };
		else if (raw.logic.kind === "expr") {
			const expr = str(raw.logic.expr, 120);
			if (expr === null || !EXPR_RE.test(expr)) return fail("circuit.logic.expr 含非法字符");
			logic = {
				kind: "expr",
				expr
			};
		} else return fail("circuit.logic.kind 必须是 \"mux\" 或 \"expr\"");
		const action = raw.action === void 0 ? void 0 : str(raw.action, 40);
		if (action === null) return fail("circuit.action 过长");
		return {
			ok: true,
			widget: {
				type: "circuit",
				title,
				chip,
				inputs,
				outputs,
				logic,
				action
			}
		};
	}
	if (type === "binary-search" || type === "damping" || type === "hanoi") {
		const title = raw.title === void 0 ? void 0 : str(raw.title, 40);
		if (title === null) return fail(type + ".title 过长");
		if (type === "hanoi") {
			const e = checkKeys(raw, [
				"type",
				"title",
				"disks"
			], type);
			if (e) return fail(e);
			const disks = num(raw.disks);
			if (disks === null || !Number.isInteger(disks) || disks < 1 || disks > 8) return fail("汉诺塔 disks 需要 1–8 的整数");
			return {
				ok: true,
				widget: {
					type,
					title,
					disks
				}
			};
		}
		if (type === "damping") {
			const e = checkKeys(raw, [
				"type",
				"title",
				"ratio"
			], type);
			if (e) return fail(e);
			const ratio = raw.ratio === void 0 ? .25 : num(raw.ratio);
			if (ratio === null || ratio < 0 || ratio > 3) return fail("阻尼比 ratio 应在 0–3 之间");
			return {
				ok: true,
				widget: {
					type,
					title,
					ratio
				}
			};
		}
		const e = checkKeys(raw, [
			"type",
			"title",
			"values",
			"target"
		], type);
		if (e) return fail(e);
		if (!Array.isArray(raw.values) || !raw.values.length || raw.values.length > 32) return fail("values 需要 1–32 个升序整数");
		const values = [];
		for (const item of raw.values) {
			const n = num(item);
			if (n === null || !Number.isSafeInteger(n) || Math.abs(n) > 99999) return fail("values 需要绝对值不超过 99999 的整数");
			if (values.length && n < values[values.length - 1]) return fail("二分查找需要升序数组");
			values.push(n);
		}
		const target = num(raw.target);
		if (target === null || !Number.isSafeInteger(target) || Math.abs(target) > 99999) return fail("target 需要绝对值不超过 99999 的整数");
		return {
			ok: true,
			widget: {
				type,
				title,
				values,
				target
			}
		};
	}
	if (type === "sine") {
		if (checkKeys(raw, ["type", "title"], type)) return fail("正弦波预设只接受 type 和 title，指定参数范围时请用 plot");
		return validateWidget({
			type: "plot",
			title: raw.title,
			expr: "A*sin(2*pi*f*x+p)",
			formula: "y = A \\sin(2\\pi f x + \\varphi)",
			xMin: -2,
			xMax: 2,
			yMin: -3,
			yMax: 3,
			at: .25,
			params: [
				{
					name: "A",
					label: "振幅 A",
					value: 1,
					min: 0,
					max: 3,
					step: .01
				},
				{
					name: "f",
					label: "频率 f",
					value: 1,
					min: .25,
					max: 4,
					step: .05
				},
				{
					name: "p",
					label: "相位 φ（弧度）",
					value: 0,
					min: -Math.PI,
					max: Math.PI,
					step: Math.PI / 100
				}
			]
		});
	}
	if (type === "plot") {
		const e = checkKeys(raw, [
			"type",
			"title",
			"expr",
			"formula",
			"params",
			"xMin",
			"xMax",
			"yMin",
			"yMax",
			"state",
			"height",
			"width",
			"compare",
			"label",
			"compareLabel",
			"at"
		], "plot");
		if (e) return fail(e);
		const expr = plotExpression(raw.expr);
		if (expr === null || !EXPR_RE.test(expr)) return fail("plot.expr 需要函数表达式或有限数值");
		const compare = raw.compare === void 0 ? void 0 : plotExpression(raw.compare);
		if (compare === null || compare !== void 0 && !EXPR_RE.test(compare)) return fail("plot.compare 需要第二条函数表达式");
		const label = raw.label === void 0 ? void 0 : str(raw.label, 24)?.trim();
		const compareLabel = raw.compareLabel === void 0 ? void 0 : str(raw.compareLabel, 24)?.trim();
		if (raw.label !== void 0 && !label || raw.compareLabel !== void 0 && (!compareLabel || !compare)) return fail("曲线标签需要 1–24 个字符，compareLabel 需配合 compare");
		const xMin = num(raw.xMin), xMax = num(raw.xMax);
		if (xMin === null || xMax === null) return fail(`plot.${xMin === null ? "xMin" : "xMax"} 需要有限数值，不带单位`);
		if (xMax <= xMin || xMax - xMin > 1e4) return fail("plot 需要 xMin < xMax，跨度不超过 10000，xMin 可以为 0");
		const at = raw.at === void 0 ? void 0 : num(raw.at);
		if (at === null || at !== void 0 && (at < xMin || at > xMax)) return fail("plot.at 必须在横轴范围内");
		const yMin = raw.yMin === void 0 ? void 0 : num(raw.yMin);
		if (yMin === null) return fail("plot.yMin 非法");
		const yMax = raw.yMax === void 0 ? void 0 : num(raw.yMax);
		if (yMax === null) return fail("plot.yMax 非法");
		if (yMin !== void 0 && yMax !== void 0 && yMax <= yMin) return fail("yMax 必须大于 yMin");
		let params = [];
		if (raw.params !== void 0) {
			if (!Array.isArray(raw.params) || raw.params.length > 4) return fail("plot.params 最多 4 个");
			for (const p of raw.params) {
				if (!isObj(p)) return fail("plot.params[] 不是对象");
				const pe = checkKeys(p, [
					"name",
					"value",
					"min",
					"max",
					"step",
					"label"
				], "plot.params[]");
				if (pe) return fail(pe);
				const name = str(p.name, 16);
				if (name === null || !ID_RE.test(name) || name === "x") return fail("plot.params[].name 非法");
				const value = num(p.value), min = num(p.min), max = num(p.max);
				if (value === null || min === null || max === null || max <= min || value < min || value > max) return fail(`plot.params[${name}] 的 value/min/max 非法`);
				const step = sliderStep(p.step, min, max);
				if (step === null) return fail(`plot.params[${name}].step 必须是正数`);
				const label = p.label === void 0 ? name : str(p.label, 16);
				if (label === null) return fail(`plot.params[${name}].label 过长`);
				params = [...params, {
					name,
					value,
					min,
					max,
					step,
					label
				}];
			}
		}
		const title = raw.title === void 0 ? void 0 : str(raw.title, 40);
		if (title === null) return fail("plot.title 过长");
		const state = raw.state;
		if (Array.isArray(state?.controls)) for (const c of state.controls) {
			if (typeof c !== "object" || c === null) continue;
			const ctl = c;
			if (ctl.kind !== "slider") continue;
			const name = str(ctl.id, 16);
			const value = num(ctl.value);
			const min = num(ctl.min);
			const max = num(ctl.max);
			if (name === null || !ID_RE.test(name) || name === "x") continue;
			if (value === null || min === null || max === null || max <= min || value < min || value > max) continue;
			const step = sliderStep(ctl.step, min, max);
			if (step === null) continue;
			if (params.some((p) => p.name === name)) continue;
			if (params.length >= 4) break;
			params = [...params, {
				name,
				value,
				min,
				max,
				step,
				label: str(ctl.label, 16) ?? name
			}];
		}
		const canvas = readCanvas(raw);
		if (canvas === null) return fail("plot.height/width 需要 160–900 / 240–900");
		const formula = typeof raw.formula === "string" && raw.formula.length <= 400 ? raw.formula : void 0;
		if (raw.formula !== void 0 && formula === void 0) return fail("plot.formula 需要 1–400 字符的 LaTeX");
		const names = params.map((p) => p.name);
		if (new Set(names).size !== names.length) return fail("参数名不能重复");
		const input = [expr, ...compare ? [compare] : []];
		const alias = !names.includes("t") && !input.some((s) => /\bx\b/.test(s));
		const expressions = input.map((s) => alias ? s.replace(/\bt\b/g, "x") : s);
		const variables = /* @__PURE__ */ new Set();
		for (const expression of expressions) {
			const check = compileExprDiag(expression, names);
			if (!check.ok) return fail(check.reason);
			for (const name of check.variables) variables.add(name);
		}
		for (const name of names) {
			if (["pi", "e"].includes(name) || Object.hasOwn(Object.prototype, name)) return fail("请更换保留参数名 " + name);
			if (!variables.has(name)) return fail("表达式没有使用滑块参数 " + name);
		}
		return {
			ok: true,
			widget: {
				type,
				title,
				expr: expressions[0],
				compare: expressions[1],
				label,
				compareLabel,
				at,
				formula,
				params,
				xMin,
				xMax,
				yMin,
				yMax,
				...canvas
			}
		};
	}
	if (type === "card") {
		const e = checkKeys(raw, [
			"type",
			"title",
			"body",
			"tone",
			"buttons"
		], "card");
		if (e) return fail(e);
		const body = str(raw.body, 600);
		if (body === null) return fail("card.body 需要 1–600 字符");
		const title = raw.title === void 0 ? void 0 : str(raw.title, 40);
		if (title === null) return fail("card.title 过长");
		let tone = "info";
		if (raw.tone !== void 0) {
			if (raw.tone === "info" || raw.tone === "success" || raw.tone === "warning" || raw.tone === "danger") tone = raw.tone;
			else return fail("card.tone 非法");
		}
		let buttons = [];
		if (raw.buttons !== void 0) {
			if (!Array.isArray(raw.buttons) || raw.buttons.length > 3) return fail("card.buttons 最多 3 个");
			for (const b of raw.buttons) {
				if (!isObj(b)) return fail("card.buttons[] 不是对象");
				const be = checkKeys(b, [
					"label",
					"action",
					"payload"
				], "card.buttons[]");
				if (be) return fail(be);
				const label = str(b.label, 12);
				if (label === null || !LABEL_RE.test(label)) return fail("card.buttons[].label 非法");
				const action = str(b.action, 40);
				if (action === null || !ID_RE.test(action)) return fail("card.buttons[].action 非法");
				let payload = {};
				if (b.payload !== void 0) {
					if (!isObj(b.payload)) return fail("card.buttons[].payload 不是对象");
					for (const [k, v] of Object.entries(b.payload)) {
						if (!ID_RE.test(k)) return fail(`card.buttons[].payload 键 "${k}" 非法`);
						if (typeof v === "string") {
							if (v.length > 80) return fail("payload 字符串过长");
							payload[k] = v;
						} else if (typeof v === "number" && Number.isFinite(v) || typeof v === "boolean") payload[k] = v;
						else return fail(`card.buttons[].payload.${k} 类型非法`);
					}
				}
				buttons = [...buttons, {
					label,
					action,
					payload
				}];
			}
		}
		return {
			ok: true,
			widget: {
				type: "card",
				title,
				body,
				tone,
				buttons
			}
		};
	}
	return fail(`未知 type "${String(type)}"（支持：math / circuit / plot / damping / binary-search / hanoi / card / graph / mindmap / prims / program）`);
}
/** 诊断版：返回失败原因而不是静默 null。渲染器用它把原因画在图上。 */
function compileExprDiag(expr, paramNames) {
	const bad = (reason) => ({
		ok: false,
		reason
	});
	if (typeof expr !== "string") return bad("expr 不是字符串");
	if (!/^[A-Za-z0-9_+\-*/^().\s]{1,120}$/.test(expr)) {
		const bad_ch = [...expr].find((c) => !/[A-Za-z0-9_+\-*/^().\s]/.test(c));
		return bad(`非法字符 U+${bad_ch?.codePointAt(0)?.toString(16).toUpperCase()} "${bad_ch}"`);
	}
	const FN = {
		sin: Math.sin,
		cos: Math.cos,
		tan: Math.tan,
		sqrt: Math.sqrt,
		abs: Math.abs,
		exp: Math.exp,
		log: Math.log,
		ln: Math.log
	};
	const CONST = {
		pi: Math.PI,
		e: Math.E
	};
	const tokens = expr.match(/([A-Za-z_][A-Za-z0-9_]*|\d+\.?\d*|\.\d+|[+\-*/^()])/g);
	if (tokens === null) return bad("tokenizer 返回空");
	if (tokens.join("") !== expr.replace(/\s+/g, "")) return bad(`token 拼接不等于原文: tokens=[${tokens.join(",")}]`);
	if (paramNames.some((n) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(n))) return bad(`paramNames 非法: ${JSON.stringify(paramNames)}`);
	let pos = 0;
	let unknownName = null;
	const peek = () => tokens[pos];
	const next = () => tokens[pos++];
	const isIdent = (t) => t !== void 0 && /^[A-Za-z_]/.test(t);
	const isNum = (t) => t !== void 0 && /^[\d.]/.test(t);
	const variables = /* @__PURE__ */ new Set();
	function primary() {
		const t = next();
		if (t === void 0) return null;
		if (t === "(") {
			const e = expr0();
			return next() === ")" ? e : null;
		}
		if (isNum(t)) return {
			k: "num",
			v: parseFloat(t)
		};
		if (isIdent(t)) {
			if (peek() === "(") {
				if (!Object.hasOwn(FN, t)) return null;
				next();
				const a = expr0();
				if (a === null || next() !== ")") return null;
				return {
					k: "call",
					fn: t,
					a
				};
			}
			if (t === "x" || paramNames.includes(t) || Object.hasOwn(CONST, t)) {
				variables.add(t);
				return {
					k: "var",
					name: t
				};
			}
			unknownName = t;
			return null;
		}
		return null;
	}
	function signedPower() {
		if (peek() === "-" || peek() === "+") {
			const sign = next();
			const a = signedPower();
			return a === null || sign === "+" ? a : {
				k: "un",
				op: "-",
				a
			};
		}
		const a = primary();
		if (a === null || peek() !== "^") return a;
		next();
		const b = signedPower();
		return b === null ? null : {
			k: "bin",
			op: "^",
			a,
			b
		};
	}
	function term() {
		let a = signedPower();
		if (a === null) return null;
		while (peek() === "*" || peek() === "/") {
			const op = next();
			const b = signedPower();
			if (b === null) return null;
			a = {
				k: "bin",
				op,
				a,
				b
			};
		}
		return a;
	}
	function expr0() {
		let a = term();
		if (a === null) return null;
		while (peek() === "+" || peek() === "-") {
			const op = next();
			const b = term();
			if (b === null) return null;
			a = {
				k: "bin",
				op,
				a,
				b
			};
		}
		return a;
	}
	const root = expr0();
	if (root === null) {
		if (unknownName !== null) {
			const known = [
				"x",
				...paramNames,
				...Object.keys(CONST)
			].join("、");
			return bad(`未知名字 "${unknownName}"（可用：${known}）`);
		}
		return bad(`解析失败 @token[${pos}]=${JSON.stringify(tokens[pos])} tokens=[${tokens.join(",")}]`);
	}
	if (pos !== tokens.length) return bad(`残余 token @${pos}: ${JSON.stringify(tokens.slice(pos))}`);
	let lastReason = "";
	const evalNode = (n, vars) => {
		switch (n.k) {
			case "num": return n.v;
			case "var": {
				const v = n.name === "x" ? vars.x : CONST[n.name] ?? vars[n.name];
				if (typeof v !== "number" || !Number.isFinite(v)) {
					lastReason = `变量 ${n.name} 非数字: ${typeof v} ${String(v).slice(0, 20)}`;
					return null;
				}
				return v;
			}
			case "un": {
				const a = evalNode(n.a, vars);
				return a === null ? null : -a;
			}
			case "call": {
				const a = evalNode(n.a, vars);
				if (a === null) return null;
				const r = FN[n.fn](a);
				return Number.isFinite(r) ? r : null;
			}
			case "bin": {
				const a = evalNode(n.a, vars), b = evalNode(n.b, vars);
				if (a === null || b === null) return null;
				let r;
				if (n.op === "+") r = a + b;
				else if (n.op === "-") r = a - b;
				else if (n.op === "*") r = a * b;
				else if (n.op === "/") r = a / b;
				else r = Math.pow(a, b);
				return Number.isFinite(r) ? r : null;
			}
		}
	};
	const fn = (vars) => {
		lastReason = "";
		const r = evalNode(root, vars);
		if (r === null && !lastReason) lastReason = "运算结果非有限数（如除零/溢出）";
		return r;
	};
	fn.reason = () => lastReason;
	return {
		ok: true,
		fn,
		variables
	};
}
function compileExpr(expr, paramNames) {
	const d = compileExprDiag(expr, paramNames);
	return d.ok ? d.fn : () => null;
}
// src/shared/tex.ts
const GREEK = {
	alpha: "α",
	beta: "β",
	gamma: "γ",
	delta: "δ",
	epsilon: "ε",
	zeta: "ζ",
	eta: "η",
	theta: "θ",
	iota: "ι",
	kappa: "κ",
	lambda: "λ",
	mu: "μ",
	nu: "ν",
	xi: "ξ",
	pi: "π",
	rho: "ρ",
	sigma: "σ",
	tau: "τ",
	upsilon: "υ",
	phi: "φ",
	chi: "χ",
	psi: "ψ",
	omega: "ω",
	Gamma: "Γ",
	Delta: "Δ",
	Theta: "Θ",
	Lambda: "Λ",
	Xi: "Ξ",
	Pi: "Π",
	Sigma: "Σ",
	Phi: "Φ",
	Psi: "Ψ",
	Omega: "Ω"
};
const SYMBOLS = {
	times: "×",
	cdot: "·",
	div: "÷",
	pm: "±",
	mp: "∓",
	ast: "∗",
	le: "≤",
	leq: "≤",
	ge: "≥",
	geq: "≥",
	ne: "≠",
	neq: "≠",
	approx: "≈",
	equiv: "≡",
	sim: "∼",
	to: "→",
	rightarrow: "→",
	leftarrow: "←",
	Rightarrow: "⇒",
	Leftrightarrow: "⇔",
	mapsto: "↦",
	infty: "∞",
	partial: "∂",
	nabla: "∇",
	sum: "∑",
	prod: "∏",
	int: "∫",
	oint: "∮",
	in: "∈",
	notin: "∉",
	subset: "⊂",
	cup: "∪",
	cap: "∩",
	forall: "∀",
	exists: "∃",
	angle: "∠",
	perp: "⊥",
	parallel: "∥",
	degree: "°",
	prime: "′",
	ldots: "…",
	cdots: "⋯",
	langle: "⟨",
	rangle: "⟩",
	lbrace: "{",
	rbrace: "}",
	"%": "%",
	"&": "&",
	"#": "#",
	"_": "_",
	quad: " ",
	qquad: "  "
};
const FUNCS = /* @__PURE__ */ new Set([
	"sin",
	"cos",
	"tan",
	"cot",
	"sec",
	"csc",
	"arcsin",
	"arccos",
	"arctan",
	"sinh",
	"cosh",
	"tanh",
	"log",
	"ln",
	"lg",
	"exp",
	"max",
	"min",
	"lim",
	"det",
	"dim",
	"gcd",
	"mod"
]);
/** 关系符/二元算符：两侧要留空隙 */
const BINARY = /* @__PURE__ */ new Set([
	"+",
	"−",
	"-",
	"=",
	"<",
	">",
	"×",
	"·",
	"÷",
	"±",
	"∓",
	"≤",
	"≥",
	"≠",
	"≈",
	"≡",
	"→",
	"←",
	"⇒",
	"⇔",
	"∈",
	"⊂",
	"∪",
	"∩",
	"∼",
	"↦"
]);
/** 单字符宽度（em），按无衬线字体粗估；渲染时用 textLength 强制对齐，误差不会累积 */
function charWidth(ch) {
	if (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch)) return 1;
	if (ch === " ") return .28;
	if ("iIlj|!.,:;'`".includes(ch)) return .28;
	if ("mwMW".includes(ch)) return .82;
	if ("frt".includes(ch)) return .4;
	if ("()[]{}".includes(ch)) return .36;
	if ("-−+=<>~±×·÷≤≥≠≈".includes(ch)) return .62;
	if (/[0-9]/.test(ch)) return .56;
	if (/[A-Z]/.test(ch)) return .68;
	if (/[a-z]/.test(ch)) return .52;
	if (/[\u0391-\u03c9]/.test(ch)) return .6;
	return .58;
}
function textWidth(text, size) {
	let w = 0;
	for (const ch of text) w += charWidth(ch);
	return w * size;
}
/** 把 TeX 切成 token：命令、花括号、上下标、普通字符 */
function tokenize(src) {
	const out = [];
	let i = 0;
	while (i < src.length) {
		const ch = src[i];
		if (ch === "\\") {
			let j = i + 1;
			if (j < src.length && /[A-Za-z]/.test(src[j])) {
				while (j < src.length && /[A-Za-z]/.test(src[j])) j++;
				out.push(src.slice(i, j));
				i = j;
			} else {
				out.push(src.slice(i, j + 1));
				i = j + 1;
			}
			continue;
		}
		if (ch === "{" || ch === "}" || ch === "^" || ch === "_") {
			out.push(ch);
			i++;
			continue;
		}
		if (ch === " ") {
			i++;
			continue;
		}
		out.push(ch);
		i++;
	}
	return out;
}
function parseSeq(tokens, pos, stopAtBrace = false) {
	const nodes = [];
	while (pos.i < tokens.length) {
		const t = tokens[pos.i];
		if (t === "}") {
			if (stopAtBrace) {
				pos.i++;
				break;
			}
			pos.i++;
			continue;
		}
		if (t === "^" || t === "_") {
			pos.i++;
			const arg = parseArg(tokens, pos);
			const last = nodes.pop();
			if (last === void 0) {
				nodes.push({
					kind: "script",
					base: {
						kind: "run",
						text: "",
						upright: true,
						italic: false
					},
					sup: t === "^" ? arg : void 0,
					sub: t === "_" ? arg : void 0
				});
				continue;
			}
			if (last.kind === "script") {
				if (t === "^") last.sup = arg;
				else last.sub = arg;
				nodes.push(last);
				continue;
			}
			nodes.push({
				kind: "script",
				base: last,
				sup: t === "^" ? arg : void 0,
				sub: t === "_" ? arg : void 0
			});
			continue;
		}
		if (t === "\\frac") {
			pos.i++;
			const num = parseArg(tokens, pos);
			const den = parseArg(tokens, pos);
			nodes.push({
				kind: "frac",
				num,
				den
			});
			continue;
		}
		if (t === "\\sqrt") {
			pos.i++;
			nodes.push({
				kind: "sqrt",
				body: parseArg(tokens, pos)
			});
			continue;
		}
		if (t === "\\text" || t === "\\mathrm" || t === "\\mathbf" || t === "\\operatorname") {
			pos.i++;
			const raw = readRawGroup(tokens, pos);
			nodes.push({
				kind: "run",
				text: raw,
				upright: true,
				italic: false
			});
			continue;
		}
		if (t === "\\left" || t === "\\right") {
			pos.i++;
			continue;
		}
		if (t.startsWith("\\")) {
			pos.i++;
			const name = t.slice(1);
			if (GREEK[name] !== void 0) {
				nodes.push({
					kind: "run",
					text: GREEK[name],
					upright: false,
					italic: true
				});
				continue;
			}
			if (SYMBOLS[name] !== void 0) {
				nodes.push({
					kind: "run",
					text: SYMBOLS[name],
					upright: true,
					italic: false
				});
				continue;
			}
			if (FUNCS.has(name)) {
				nodes.push({
					kind: "run",
					text: name,
					upright: true,
					italic: false
				});
				nodes.push({
					kind: "space",
					w: .18
				});
				continue;
			}
			nodes.push({
				kind: "run",
				text: name,
				upright: true,
				italic: false
			});
			continue;
		}
		pos.i++;
		if (t === "{") {
			const inner = parseSeq(tokens, pos, true);
			nodes.push(...inner);
			continue;
		}
		if (t === "~") {
			nodes.push({
				kind: "space",
				w: .3
			});
			continue;
		}
		nodes.push({
			kind: "run",
			text: t,
			upright: /[0-9+\-−=<>(),.]/.test(t),
			italic: /[a-zA-Z]/.test(t)
		});
	}
	return nodes;
}
function parseArg(tokens, pos) {
	const t = tokens[pos.i];
	if (t === "{") {
		pos.i++;
		return parseSeq(tokens, pos, true);
	}
	if (t === void 0) return [];
	pos.i++;
	if (t.startsWith("\\")) {
		const name = t.slice(1);
		if (GREEK[name] !== void 0) return [{
			kind: "run",
			text: GREEK[name],
			upright: false,
			italic: true
		}];
		if (SYMBOLS[name] !== void 0) return [{
			kind: "run",
			text: SYMBOLS[name],
			upright: true,
			italic: false
		}];
		return [{
			kind: "run",
			text: name,
			upright: true,
			italic: false
		}];
	}
	return [{
		kind: "run",
		text: t,
		upright: /[0-9+\-−=<>(),.]/.test(t),
		italic: /[a-zA-Z]/.test(t)
	}];
}
function readRawGroup(tokens, pos) {
	if (tokens[pos.i] !== "{") {
		const t = tokens[pos.i];
		pos.i++;
		return t ?? "";
	}
	pos.i++;
	let depth = 1;
	let out = "";
	while (pos.i < tokens.length && depth > 0) {
		const t = tokens[pos.i];
		if (t === "{") depth++;
		else if (t === "}") {
			depth--;
			if (depth === 0) {
				pos.i++;
				break;
			}
		}
		if (depth > 0) out += t.startsWith("\\") ? SYMBOLS[t.slice(1)] ?? GREEK[t.slice(1)] ?? t.slice(1) : t;
		pos.i++;
	}
	return out;
}
/**
* 平移路径：`path.d` 是字符串，坐标烤在里面，必须自己解析。
* 每个命令的参数形状不同（H/V 单值、A 只有最后一对是坐标），所以要按命令表处理。
*/
const PATH_ARITY = {
	M: {
		pairs: 1,
		singles: 0
	},
	L: {
		pairs: 1,
		singles: 0
	},
	T: {
		pairs: 1,
		singles: 0
	},
	C: {
		pairs: 3,
		singles: 0
	},
	S: {
		pairs: 2,
		singles: 0
	},
	Q: {
		pairs: 2,
		singles: 0
	},
	H: {
		pairs: 0,
		singles: 1
	},
	V: {
		pairs: 0,
		singles: 1
	},
	A: {
		pairs: 1,
		singles: 5,
		arc: true
	},
	Z: {
		pairs: 0,
		singles: 0
	}
};
function offsetPathD(d, dx, dy) {
	if (dx === 0 && dy === 0) return d;
	const out = [];
	const re = /([MLHVCSQTAZmlhvcsqtaz])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/g;
	let cmd = "";
	let buf = [];
	const flush = () => {
		if (buf.length === 0) return;
		const spec = PATH_ARITY[cmd.toUpperCase()];
		if (spec === void 0) {
			out.push(cmd + buf.join(" "));
			buf = [];
			return;
		}
		const nums = buf.map(Number);
		const upper = cmd === cmd.toUpperCase();
		const sx = upper ? dx : dx;
		const sy = upper ? dy : dy;
		if (spec.arc === true) {
			for (let i = 0; i < nums.length; i += 7) {
				const seg = nums.slice(i, i + 7);
				if (seg.length >= 7) {
					seg[5] = (seg[5] ?? 0) + sx;
					seg[6] = (seg[6] ?? 0) + sy;
				}
				out.push(cmd + seg.join(" "));
				cmd = cmd === "A" ? "A" : "a";
			}
			buf = [];
			return;
		}
		for (let i = 0; i < spec.singles; i++) if (nums[i] !== void 0) nums[i] = (nums[i] ?? 0) + (i === 0 ? sx : sy);
		const off = spec.singles;
		for (let i = 0; i < spec.pairs; i++) {
			if (nums[off + i * 2] !== void 0) nums[off + i * 2] = (nums[off + i * 2] ?? 0) + sx;
			if (nums[off + i * 2 + 1] !== void 0) nums[off + i * 2 + 1] = (nums[off + i * 2 + 1] ?? 0) + sy;
		}
		out.push(cmd + nums.map((n) => Math.round(n * 1e3) / 1e3).join(" "));
		if (cmd === "M") cmd = "L";
		buf = [];
	};
	let m;
	while ((m = re.exec(d)) !== null) if (m[1] !== void 0) {
		flush();
		cmd = m[1];
	} else buf.push(m[2]);
	flush();
	return out.join(" ");
}
function shift(prims, dx, dy) {
	return prims.map((p) => {
		const q = { ...p };
		for (const k of [
			"x",
			"x1",
			"x2",
			"cx"
		]) if (typeof q[k] === "number") q[k] = q[k] + dx;
		for (const k of [
			"y",
			"y1",
			"y2",
			"cy"
		]) if (typeof q[k] === "number") q[k] = q[k] + dy;
		if (typeof q.d === "string") q.d = offsetPathD(q.d, dx, dy);
		return q;
	});
}
function run(text, size, italic, upright) {
	if (text === "") return {
		w: 0,
		h: 0,
		d: 0,
		prims: []
	};
	const w = textWidth(text, size);
	return {
		w,
		h: size * .72,
		d: size * .22,
		prims: [{
			p: "text",
			x: 0,
			y: 0,
			t: text,
			size,
			anchor: "start",
			italic: italic && !upright,
			len: w,
			fill: "text"
		}]
	};
}
function seqBox(nodes, size) {
	const prims = [];
	let x = 0;
	let h = 0;
	let d = 0;
	let prevWasBinary = false;
	nodes.forEach((node, index) => {
		const isBinary = node.kind === "run" && node.text.length === 1 && BINARY.has(node.text);
		if (isBinary && x > 0) x += size * .22;
		if (prevWasBinary) x += size * .22;
		const box = layout(node, size);
		prims.push(...shift(box.prims, x, 0));
		x += box.w;
		h = Math.max(h, box.h);
		d = Math.max(d, box.d);
		prevWasBinary = isBinary;
	});
	return {
		w: x,
		h: h || size * .72,
		d: d || size * .22,
		prims
	};
}
function layout(node, size) {
	switch (node.kind) {
		case "run": return run(node.text, size, node.italic, node.upright);
		case "space": return {
			w: node.w * size,
			h: 0,
			d: 0,
			prims: []
		};
		case "frac": {
			const inner = size * .88;
			const num = seqBox(node.num, inner);
			const den = seqBox(node.den, inner);
			const gap = size * .14;
			const barY = -size * .3;
			const w = Math.max(num.w, den.w) + size * .28;
			const prims = [];
			prims.push(...shift(num.prims, (w - num.w) / 2, barY - gap - num.d));
			prims.push(...shift(den.prims, (w - den.w) / 2, barY + gap + den.h));
			prims.push({
				p: "line",
				x1: 0,
				y1: barY,
				x2: w,
				y2: barY,
				stroke: "text",
				sw: Math.max(1, size * .055),
				fill: "none"
			});
			return {
				w,
				h: num.h + gap + Math.abs(barY),
				d: den.d + gap + Math.abs(barY) * .2 + size * .1,
				prims
			};
		}
		case "sqrt": {
			const inner = size * .95;
			const body = seqBox(node.body, inner);
			const pad = size * .12;
			const tick = size * .42;
			const w = body.w + pad + tick;
			const top = -(body.h + size * .12);
			const prims = [];
			prims.push(...shift(body.prims, tick + pad * .4, 0));
			prims.push({
				p: "path",
				d: `M0 ${-size * .12} L${size * .16} ${-size * .32} L${size * .3} ${-size * .02} L${tick} ${top} L${w} ${top}`,
				stroke: "text",
				sw: Math.max(1, size * .055),
				fill: "none"
			});
			return {
				w,
				h: body.h + size * .16,
				d: body.d,
				prims
			};
		}
		case "script": {
			const base = layout(node.base, size);
			const prims = [...base.prims];
			const small = size * .7;
			let w = base.w;
			let h = base.h;
			let d = base.d;
			if (node.sup !== void 0) {
				const sup = seqBox(node.sup, small);
				prims.push(...shift(sup.prims, base.w + size * .02, -size * .42));
				w = Math.max(w, base.w + size * .02 + sup.w);
				h = Math.max(h, size * .42 + sup.h);
			}
			if (node.sub !== void 0) {
				const sub = seqBox(node.sub, small);
				prims.push(...shift(sub.prims, base.w + size * .02, size * .24));
				w = Math.max(w, base.w + size * .02 + sub.w);
				d = Math.max(d, size * .24 + sub.d);
			}
			return {
				w,
				h,
				d,
				prims
			};
		}
	}
}
/** 把 TeX 排成原语；原点在左边缘、基线。解析永不抛异常，失败时返回错误串由调用方决定怎么显示。 */
function texToPrims(tex, size = 15) {
	try {
		return {
			ok: true,
			box: seqBox(parseSeq(tokenize(tex), { i: 0 }), size)
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
	}
}
/** 给外部用：按 anchor 把公式摆到 (x, y) */
function placeTex(tex, x, y, size, anchor) {
	const laid = texToPrims(tex, size);
	if (!laid.ok) return { error: laid.error };
	const dx = anchor === "start" ? x : anchor === "middle" ? x - laid.box.w / 2 : x - laid.box.w;
	return {
		prims: shift(laid.box.prims, dx, y),
		w: laid.box.w
	};
}
// src/shared/prims.ts
/**
* primitive 协议：矢量绘图原语。这是整个 widget 的底座。
*
* 模型（或上层预设）写一串原语，渲染器编译成 SVG。坐标、颜色、线宽都是数据，
* 没有脚本、没有外部资源、没有事件字符串。
*
* 单字母键是为了省 token；完整键名也接受（校验时归一化）。
*
* 安全边界：
*  - path 的 d 只认 M/L/H/V/C/S/Q/T/A/Z + 数字 + 逗号/空格/负号/小数点；不认 url()/var() 之外的 CSS。
*  - 颜色只认 #rgb/#rrggbb/#rrggbbaa 或主题 token 名（primary/text/muted/border/surface/danger/success/warning）。
*  - 坐标绝对值 ≤ 10000；每张图原语数 ≤ 400；字符串长度有上限。
*  - 没有任何字段能触发脚本或网络请求。
*/
const PRIM_LIMITS = {
	count: 400,
	coord: 1e4,
	str: 120,
	dLen: 600,
	ptsCount: 64,
	textLen: 80,
	depth: 6
};
const COLOR_TOKENS = /* @__PURE__ */ new Set([
	"primary",
	"text",
	"muted",
	"border",
	"surface",
	"surface2",
	"danger",
	"success",
	"warning",
	"accent",
	"bg"
]);
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const D_TOKEN = /^[MLHVCSQTAZmlhvcsqtaz]$/;
const NUM = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;
const KEY_ALIASES = {
	on: "on",
	off: "off",
	opacity: "opacity",
	alpha: "opacity",
	p: "p",
	primitive: "p",
	type: "p",
	cx: "cx",
	cy: "cy",
	r: "r",
	radius: "r",
	x: "x",
	y: "y",
	w: "w",
	h: "h",
	width: "w",
	height: "h",
	rx: "rx",
	x1: "x1",
	y1: "y1",
	x2: "x2",
	y2: "y2",
	stroke: "stroke",
	color: "stroke",
	fill: "fill",
	sw: "sw",
	"stroke-width": "sw",
	strokeWidth: "sw",
	dash: "dash",
	"stroke-dasharray": "dash",
	arrow: "arrow",
	bind: "bind",
	label: "label",
	t: "t",
	text: "t",
	size: "size",
	"font-size": "size",
	fontSize: "size",
	anchor: "anchor",
	"text-anchor": "anchor",
	weight: "weight",
	"font-weight": "weight",
	mono: "mono",
	italic: "italic",
	items: "items",
	translate: "translate",
	pts: "pts",
	points: "pts",
	d: "d",
	tex: "tex",
	latex: "tex",
	formula: "tex",
	len: "len"
};
new Set(Object.values(KEY_ALIASES));
var Err = class {
	err;
	constructor(err) {
		this.err = err;
	}
};
const isErr = (v) => v instanceof Err;
function normColor(v, at) {
	if (v === void 0) return null;
	if (typeof v !== "string") return new Err(`${at}: 颜色必须是字符串`);
	const s = v.trim();
	if (s === "none" || s === "transparent") return s;
	if (HEX.test(s)) return s;
	if (COLOR_TOKENS.has(s)) return s;
	if (/^var\(--dsw-alias-[a-z0-9-]+\)$/.test(s)) return s;
	return new Err(`${at}: 颜色 "${s}" 不是 #hex 或主题 token`);
}
function normNum(v, at, opt = {}) {
	if (v === void 0) return opt.def === void 0 ? null : opt.def;
	if (typeof v !== "number" || !Number.isFinite(v)) return new Err(`${at}: 需要有限数字`);
	if (opt.min !== void 0 && v < opt.min) return new Err(`${at}: 不能小于 ${opt.min}`);
	if (opt.max !== void 0 && v > opt.max) return new Err(`${at}: 不能大于 ${opt.max}`);
	return v;
}
/** SVG path d 校验：token 化后只认白名单命令和数字；坐标绝对值有上限。 */
function validatePathD(d) {
	if (typeof d !== "string") return "path.d 必须是字符串";
	if (d.length > PRIM_LIMITS.dLen) return `path.d 超过 ${PRIM_LIMITS.dLen} 字符`;
	if (/NaN|Infinity/i.test(d)) return "path.d 含 NaN/Infinity：计算坐标后要过滤非有限值（例如 sin(x)/x 在 x=0）";
	if (/[^MLHVCSQTAZmlhvcsqtaz0-9.,\s\-+eE]/.test(d)) return "path.d 含非法字符";
	const toks = d.match(/[MLHVCSQTAZmlhvcsqtaz]|[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?/g);
	if (toks === null) return "path.d 无法解析";
	let n = 0;
	for (const t of toks) {
		if (D_TOKEN.test(t)) {
			n++;
			if (n > 80) return "path.d 命令过多";
			continue;
		}
		if (!NUM.test(t)) return `path.d 含非法 token "${t}"`;
		if (Math.abs(parseFloat(t)) > PRIM_LIMITS.coord) return "path.d 坐标超限";
	}
	return null;
}
let budget = 0;
function walk(raw, depth, at, out) {
	if (depth > PRIM_LIMITS.depth) return `${at}: 嵌套超过 ${PRIM_LIMITS.depth} 层`;
	if (--budget < 0) return `原语总数超过 ${PRIM_LIMITS.count}`;
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return `${at}: 原语必须是对象`;
	const o0 = raw;
	const o = {};
	for (const [k, v] of Object.entries(o0)) {
		const nk = KEY_ALIASES[k];
		if (nk === void 0) return `${at}: 未知字段 "${k}"`;
		if (nk in o) return `${at}: 字段 "${k}" 与已有键重复`;
		o[nk] = v;
	}
	const p = o.p;
	if (typeof p !== "string") return `${at}: 缺少 p`;
	const bind = o.bind === void 0 ? void 0 : typeof o.bind === "string" && /^[A-Za-z][A-Za-z0-9_]{0,15}(\|[A-Za-z][A-Za-z0-9_]{0,15})?$/.test(o.bind) ? o.bind : null;
	if (bind === null) return `${at}: bind 非法`;
	const stroke = normColor(o.stroke, `${at}.stroke`);
	if (isErr(stroke)) return stroke.err;
	const fill = normColor(o.fill, `${at}.fill`);
	if (isErr(fill)) return fill.err;
	const sw = normNum(o.sw, `${at}.sw`, {
		min: .1,
		max: 20
	});
	if (isErr(sw)) return sw.err;
	const dash = o.dash === void 0 ? void 0 : o.dash === true || o.dash === "dash" || o.dash === "dashed" ? "5,4" : o.dash === false || o.dash === "solid" ? void 0 : typeof o.dash === "string" && /^\d{1,3}([, ]\d{1,3}){0,3}$/.test(o.dash) ? o.dash : null;
	if (dash === null) return `${at}.dash 非法（写 "5,4" 或 true）`;
	if (dash === null) return `${at}.dash 非法（只认 "4,2" 这种数字对）`;
	const arrow = o.arrow === void 0 ? void 0 : o.arrow === "end" || o.arrow === "start" || o.arrow === "both" ? o.arrow : null;
	if (arrow === null) return `${at}.arrow 非法`;
	const onC = normColor(o.on, `${at}.on`);
	if (isErr(onC)) return onC.err;
	const offC = normColor(o.off, `${at}.off`);
	if (isErr(offC)) return offC.err;
	const onOff = {
		on: onC ?? void 0,
		off: offC ?? void 0
	};
	const opacity = normNum(o.opacity, `${at}.opacity`, {
		min: 0,
		max: 1
	});
	if (isErr(opacity)) return opacity.err;
	switch (p) {
		case "g": {
			if (!Array.isArray(o.items)) return `${at}: g 需要 items 数组`;
			const items = [];
			const sub = (() => {
				for (let i = 0; i < o.items.length; i++) {
					const e = walk(o.items[i], depth + 1, `${at}.items[${i}]`, items);
					if (e) return e;
				}
				return null;
			})();
			if (sub) return sub;
			let translate;
			if (o.translate !== void 0) {
				if (!Array.isArray(o.translate) || o.translate.length !== 2) return `${at}.translate 需要 [x,y]`;
				const tx = normNum(o.translate[0], `${at}.translate.x`, {
					min: -PRIM_LIMITS.coord,
					max: PRIM_LIMITS.coord
				});
				const ty = normNum(o.translate[1], `${at}.translate.y`, {
					min: -PRIM_LIMITS.coord,
					max: PRIM_LIMITS.coord
				});
				if (isErr(tx)) return tx.err;
				if (isErr(ty)) return ty.err;
				translate = [tx ?? 0, ty ?? 0];
			}
			out.push({
				p: "g",
				items,
				translate,
				opacity: opacity ?? void 0,
				bind
			});
			return null;
		}
		case "circle": {
			const cx = normNum(o.cx, `${at}.cx`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(cx)) return cx.err;
			if (cx === null) return `${at}: circle 需要 cx`;
			const cy = normNum(o.cy, `${at}.cy`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(cy)) return cy.err;
			if (cy === null) return `${at}: circle 需要 cy`;
			const r = normNum(o.r, `${at}.r`, {
				min: 0,
				max: PRIM_LIMITS.coord
			});
			if (isErr(r)) return r.err;
			if (r === null) return `${at}: circle 需要 r`;
			const label = o.label === void 0 ? void 0 : typeof o.label === "string" && o.label.length <= PRIM_LIMITS.textLen ? o.label : null;
			if (label === null) return `${at}.label 过长`;
			out.push({
				p,
				cx,
				cy,
				r,
				stroke: stroke ?? void 0,
				fill: fill ?? void 0,
				sw: sw ?? void 0,
				dash,
				bind,
				...onOff,
				opacity: opacity ?? void 0,
				label
			});
			return null;
		}
		case "rect": {
			const x = normNum(o.x, `${at}.x`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(x)) return x.err;
			if (x === null) return `${at}: rect 需要 x`;
			const y = normNum(o.y, `${at}.y`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(y)) return y.err;
			if (y === null) return `${at}: rect 需要 y`;
			const w = normNum(o.w, `${at}.w`, {
				min: 0,
				max: PRIM_LIMITS.coord
			});
			if (isErr(w)) return w.err;
			if (w === null) return `${at}: rect 需要 w`;
			const h = normNum(o.h, `${at}.h`, {
				min: 0,
				max: PRIM_LIMITS.coord
			});
			if (isErr(h)) return h.err;
			if (h === null) return `${at}: rect 需要 h`;
			const rx = normNum(o.rx, `${at}.rx`, {
				min: 0,
				max: 200
			});
			if (isErr(rx)) return rx.err;
			out.push({
				p,
				x,
				y,
				w,
				h,
				rx: rx ?? void 0,
				stroke: stroke ?? void 0,
				fill: fill ?? void 0,
				sw: sw ?? void 0,
				dash,
				bind,
				...onOff,
				opacity: opacity ?? void 0
			});
			return null;
		}
		case "line": {
			const x1 = normNum(o.x1, `${at}.x1`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(x1)) return x1.err;
			if (x1 === null) return `${at}: line 需要 x1`;
			const y1 = normNum(o.y1, `${at}.y1`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(y1)) return y1.err;
			if (y1 === null) return `${at}: line 需要 y1`;
			const x2 = normNum(o.x2, `${at}.x2`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(x2)) return x2.err;
			if (x2 === null) return `${at}: line 需要 x2`;
			const y2 = normNum(o.y2, `${at}.y2`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(y2)) return y2.err;
			if (y2 === null) return `${at}: line 需要 y2`;
			out.push({
				p,
				x1,
				y1,
				x2,
				y2,
				stroke: stroke ?? void 0,
				sw: sw ?? void 0,
				dash,
				arrow,
				bind,
				...onOff,
				opacity: opacity ?? void 0
			});
			return null;
		}
		case "path": {
			const e = validatePathD(o.d);
			if (e) return `${at}: ${e}`;
			out.push({
				p,
				d: o.d,
				stroke: stroke ?? void 0,
				fill: fill ?? void 0,
				sw: sw ?? void 0,
				dash,
				arrow,
				bind,
				...onOff,
				opacity: opacity ?? void 0
			});
			return null;
		}
		case "polygon": {
			const rawPts = Array.isArray(o.pts) ? o.pts : typeof o.pts === "string" ? (o.pts.match(/-?\d+\.?\d*/g) ?? []).map(Number) : null;
			if (rawPts === null || rawPts.length < 6 || rawPts.length > PRIM_LIMITS.ptsCount * 2 || rawPts.length % 2 !== 0) return `${at}: polygon.pts 需要 3–${PRIM_LIMITS.ptsCount} 个点对`;
			const pts = [];
			for (let i = 0; i < rawPts.length; i++) {
				const v = normNum(rawPts[i], `${at}.pts[${i}]`, {
					min: -PRIM_LIMITS.coord,
					max: PRIM_LIMITS.coord
				});
				if (isErr(v)) return v.err;
				if (v === null) return `${at}.pts[${i}] 缺失`;
				pts.push(v);
			}
			out.push({
				p,
				pts,
				stroke: stroke ?? void 0,
				fill: fill ?? void 0,
				sw: sw ?? void 0,
				dash,
				bind,
				...onOff,
				opacity: opacity ?? void 0
			});
			return null;
		}
		case "tex": {
			const x = normNum(o.x, `${at}.x`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(x)) return x.err;
			if (x === null) return `${at}: tex 需要 x`;
			const y = normNum(o.y, `${at}.y`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(y)) return y.err;
			if (y === null) return `${at}: tex 需要 y`;
			if (typeof o.tex !== "string" || o.tex.length === 0 || o.tex.length > 400) return `${at}: tex 需要 1–400 字符的公式串`;
			const size = normNum(o.size, `${at}.size`, {
				min: 6,
				max: 48,
				def: 15
			});
			if (isErr(size)) return size.err;
			const anchor = o.anchor === "start" || o.anchor === "middle" || o.anchor === "end" ? o.anchor : o.anchor === void 0 ? "start" : null;
			if (anchor === null) return `${at}.anchor 非法`;
			const placed = placeTex(o.tex, x, y, size, anchor);
			if ("error" in placed) return `${at}: 公式排版失败（${placed.error}）`;
			for (const prim of placed.prims) {
				if (budget-- <= 0) return `原语数量超过上限（公式展开后）`;
				out.push(prim);
			}
			return null;
		}
		case "text": {
			const x = normNum(o.x, `${at}.x`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(x)) return x.err;
			if (x === null) return `${at}: text 需要 x`;
			const y = normNum(o.y, `${at}.y`, {
				min: -PRIM_LIMITS.coord,
				max: PRIM_LIMITS.coord
			});
			if (isErr(y)) return y.err;
			if (y === null) return `${at}: text 需要 y`;
			if (typeof o.t !== "string" || o.t.length > PRIM_LIMITS.textLen) return `${at}: text.t 需要 1–${PRIM_LIMITS.textLen} 字符`;
			const size = normNum(o.size, `${at}.size`, {
				min: 6,
				max: 72,
				def: 13
			});
			if (isErr(size)) return size.err;
			const len = normNum(o.len, `${at}.len`, {
				min: 0,
				max: 4e3
			});
			if (isErr(len)) return len.err;
			const anchor = o.anchor === void 0 ? void 0 : o.anchor === "start" || o.anchor === "middle" || o.anchor === "end" ? o.anchor : null;
			if (anchor === null) return `${at}.anchor 非法`;
			const weight = o.weight === void 0 ? void 0 : o.weight === "normal" || o.weight === "bold" ? o.weight : typeof o.weight === "number" && o.weight >= 100 && o.weight <= 900 ? o.weight : null;
			if (weight === null) return `${at}.weight 非法（normal/bold 或 100–900）`;
			const mono = o.mono === void 0 ? void 0 : typeof o.mono === "boolean" ? o.mono : null;
			if (mono === null) return `${at}.mono 必须是布尔`;
			const italic = o.italic === void 0 ? void 0 : typeof o.italic === "boolean" ? o.italic : null;
			if (italic === null) return `${at}.italic 必须是布尔`;
			out.push({
				p,
				x,
				y,
				t: o.t,
				size,
				fill: fill ?? void 0,
				anchor,
				weight,
				mono,
				italic,
				len: len ?? void 0,
				bind,
				...onOff,
				opacity: opacity ?? void 0
			});
			return null;
		}
		default: return `${at}: 未知原语 "${String(p)}"`;
	}
}
function validatePrims(raw) {
	if (!Array.isArray(raw) || raw.length === 0) return {
		ok: false,
		error: "prims 需要非空数组"
	};
	budget = PRIM_LIMITS.count;
	const out = [];
	for (let i = 0; i < raw.length; i++) {
		const e = walk(raw[i], 0, `prims[${i}]`, out);
		if (e) return {
			ok: false,
			error: e
		};
	}
	return {
		ok: true,
		prims: out
	};
}
// src/shared/graph.ts
/**
* graph 层：节点/边 + 布局 → 编译为 primitive。
*
* 模型写结构（谁连谁），不写坐标。布局算法在此：
*   layered: 按拓扑层级分列（门电路、流程图、管道）
*   tree:    根在左/上，子节点向右/下展开（思维导图、组织架构）
*   mindmap: 客户端按容器宽度排版，纯图元输出回退到 tree
*   radial:  根在中心，子节点环形展开（思维导图放射状）
*   manual:  节点自带 x/y（示意图、波面图）
*
* shape 开放注册表：内置几何 + 门符号；custom 允许一段经校验的 SVG path（0..w, 0..h 坐标系）。
* 边语义只有"连接"。可带 label 和 arrow。
*
* 可选 simulate：节点带 gate 语义时启用门级仿真（复用 state 层）。
*/
const ID = /^[A-Za-z][A-Za-z0-9_]{0,15}$/;
const SHAPES = /* @__PURE__ */ new Set([
	"rect",
	"round",
	"pill",
	"circle",
	"diamond",
	"text",
	"icon",
	"gate-and",
	"gate-or",
	"gate-nand",
	"gate-nor",
	"gate-xor",
	"gate-xnor",
	"gate-not",
	"gate-buf",
	"gate-mux"
]);
const isShape = (s) => SHAPES.has(s);
const GATES = /* @__PURE__ */ new Set([
	"and",
	"or",
	"nand",
	"nor",
	"xor",
	"xnor",
	"not",
	"buf",
	"mux"
]);
const GRAPH_LIMITS = {
	nodes: 40,
	mindmapNodes: 64,
	edges: 80,
	label: 64,
	sub: 48
};
function colorOk(c) {
	if (typeof c !== "string") return false;
	return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(c) || [
		"primary",
		"text",
		"muted",
		"border",
		"surface",
		"surface2",
		"danger",
		"success",
		"warning",
		"accent",
		"none",
		"transparent"
	].includes(c);
}
function validateGraph(raw) {
	const fail = (e) => ({
		ok: false,
		error: e
	});
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return fail("graph 必须是对象");
	const o = raw;
	for (const k of Object.keys(o)) if (![
		"type",
		"title",
		"nodes",
		"edges",
		"layout",
		"state",
		"note",
		"action",
		"width",
		"height"
	].includes(k)) return fail(`未知字段 "${k}"`);
	if (!Array.isArray(o.edges) || o.edges.length > GRAPH_LIMITS.edges) return fail(`edges 最多 ${GRAPH_LIMITS.edges} 条`);
	if (typeof o.layout !== "object" || o.layout === null) return fail("layout 必须是对象");
	const L = o.layout;
	for (const k of Object.keys(L)) if (![
		"kind",
		"dir",
		"gapX",
		"gapY",
		"radius"
	].includes(k)) return fail(`layout: 未知字段 "${k}"`);
	if (L.kind !== "layered" && L.kind !== "tree" && L.kind !== "mindmap" && L.kind !== "radial" && L.kind !== "manual") return fail("layout.kind 必须是 layered/tree/mindmap/radial/manual");
	const limit = L.kind === "mindmap" ? GRAPH_LIMITS.mindmapNodes : GRAPH_LIMITS.nodes;
	if (!Array.isArray(o.nodes) || o.nodes.length < 1 || o.nodes.length > limit) return fail(`nodes 需要 1–${limit} 个（包括根和分支）`);
	const layout = { kind: L.kind };
	if (L.dir !== void 0) {
		if (L.dir === "LR" || L.dir === "TB" || L.dir === "RL" || L.dir === "BT") layout.dir = L.dir;
		else return fail("layout.dir 非法");
	}
	for (const k of [
		"gapX",
		"gapY",
		"radius"
	]) {
		const v = L[k];
		if (v !== void 0) {
			if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 400) return fail(`layout.${k} 非法`);
			layout[k] = v;
		}
	}
	const ids = /* @__PURE__ */ new Set();
	const nodes = [];
	for (let i = 0; i < o.nodes.length; i++) {
		const n = o.nodes[i];
		if (typeof n !== "object" || n === null) return fail(`nodes[${i}] 不是对象`);
		const r = n;
		for (const k of Object.keys(r)) if (![
			"id",
			"label",
			"shape",
			"x",
			"y",
			"w",
			"h",
			"color",
			"fill",
			"gate",
			"sub"
		].includes(k)) return fail(`nodes[${i}]: 未知字段 "${k}"`);
		if (typeof r.id !== "string" || !ID.test(r.id)) return fail(`nodes[${i}].id 非法`);
		if (ids.has(r.id)) return fail(`nodes[${i}].id 重复`);
		ids.add(r.id);
		const label = r.label === void 0 ? void 0 : typeof r.label === "string" && r.label.length <= GRAPH_LIMITS.label ? r.label : null;
		if (label === null) return fail(`nodes[${i}].label 过长`);
		const sub = r.sub === void 0 ? void 0 : typeof r.sub === "string" && r.sub.length <= GRAPH_LIMITS.sub ? r.sub : null;
		if (sub === null) return fail(`nodes[${i}].sub 过长`);
		let shape;
		if (r.shape !== void 0) {
			if (typeof r.shape === "string") {
				if (!isShape(r.shape)) return fail(`nodes[${i}].shape 未知 "${r.shape}"`);
				shape = r.shape;
			} else if (typeof r.shape === "object" && r.shape !== null) {
				const c = r.shape;
				for (const k of Object.keys(c)) if (![
					"custom",
					"w",
					"h",
					"anchor"
				].includes(k)) return fail(`nodes[${i}].shape: 未知字段 "${k}"`);
				const e = validatePathD(c.custom);
				if (e) return fail(`nodes[${i}].shape.custom: ${e}`);
				if (typeof c.w !== "number" || typeof c.h !== "number" || c.w <= 0 || c.h <= 0 || c.w > 300 || c.h > 300) return fail(`nodes[${i}].shape.w/h 需要 0–300`);
				const anchor = c.anchor === void 0 ? "center" : c.anchor === "center" || c.anchor === "left" ? c.anchor : null;
				if (anchor === null) return fail(`nodes[${i}].shape.anchor 非法`);
				shape = {
					custom: c.custom,
					w: c.w,
					h: c.h,
					anchor
				};
			} else return fail(`nodes[${i}].shape 非法`);
		}
		const num = (v, k2, min, max) => v === void 0 ? void 0 : typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
		const x = num(r.x, "x", -5e3, 5e3);
		if (x === null) return fail(`nodes[${i}].x 非法`);
		const y = num(r.y, "y", -5e3, 5e3);
		if (y === null) return fail(`nodes[${i}].y 非法`);
		const w = num(r.w, "w", 8, 400);
		if (w === null) return fail(`nodes[${i}].w 非法`);
		const h = num(r.h, "h", 8, 400);
		if (h === null) return fail(`nodes[${i}].h 非法`);
		if (r.color !== void 0 && !colorOk(r.color)) return fail(`nodes[${i}].color 非法`);
		if (r.fill !== void 0 && !colorOk(r.fill)) return fail(`nodes[${i}].fill 非法`);
		let gate;
		if (r.gate !== void 0) {
			if (typeof r.gate !== "string" || !GATES.has(r.gate)) return fail(`nodes[${i}].gate 必须是 ${[...GATES].join("/")}`);
			gate = r.gate;
		}
		nodes.push({
			id: r.id,
			label,
			shape,
			x,
			y,
			w,
			h,
			color: r.color,
			fill: r.fill,
			gate,
			sub
		});
	}
	if (layout.kind === "manual") {
		for (const n of nodes) if (n.x === void 0 || n.y === void 0) return fail("manual 布局需要每个节点有 x/y");
	}
	const edges = [];
	for (let i = 0; i < o.edges.length; i++) {
		const e = o.edges[i];
		if (typeof e !== "object" || e === null) return fail(`edges[${i}] 不是对象`);
		const r = e;
		for (const k of Object.keys(r)) if (![
			"from",
			"to",
			"slot",
			"label",
			"dashed",
			"arrow",
			"color"
		].includes(k)) return fail(`edges[${i}]: 未知字段 "${k}"`);
		if (typeof r.from !== "string" || !ids.has(r.from)) return fail(`edges[${i}].from 未定义`);
		if (typeof r.to !== "string" || !ids.has(r.to)) return fail(`edges[${i}].to 未定义`);
		if (r.from === r.to) return fail(`edges[${i}]: 不能自连`);
		if (r.slot !== void 0 && (typeof r.slot !== "number" || !Number.isInteger(r.slot) || r.slot < 0 || r.slot > 15)) return fail(`edges[${i}].slot 非法`);
		if (r.label !== void 0 && (typeof r.label !== "string" || r.label.length > GRAPH_LIMITS.label)) return fail(`edges[${i}].label 过长`);
		if (r.dashed !== void 0 && typeof r.dashed !== "boolean") return fail(`edges[${i}].dashed 非法`);
		const arrow = r.arrow === void 0 ? void 0 : r.arrow === "end" || r.arrow === "start" || r.arrow === "both" || r.arrow === "none" ? r.arrow : null;
		if (arrow === null) return fail(`edges[${i}].arrow 非法`);
		if (r.color !== void 0 && !colorOk(r.color)) return fail(`edges[${i}].color 非法`);
		edges.push({
			from: r.from,
			to: r.to,
			slot: r.slot,
			label: r.label,
			dashed: r.dashed,
			arrow,
			color: r.color
		});
	}
	if (layout.kind === "mindmap") {
		if (nodes.some((n) => n.gate) || o.state !== void 0 || edges.some((e) => e.label)) return fail("思维导图只表示父子关系，请把说明放进节点 sub，门或状态图请用 layered");
		if (!mindTree(nodes, edges)) return fail("思维导图需要一个根节点，其他节点各有一个父节点，所有分支从根向外连接且不能成环");
	}
	const fanIn = {};
	for (const e of edges) fanIn[e.to] = (fanIn[e.to] ?? 0) + 1;
	for (const n of nodes) if (n.gate !== void 0) {
		const a = n.gate === "not" || n.gate === "buf" ? [1, 1] : n.gate === "mux" ? [3, 3] : [2, 8];
		const k = fanIn[n.id] ?? 0;
		if (k < a[0] || k > a[1]) return fail(`门 ${n.id}（${n.gate}）需要 ${a[0]}–${a[1]} 个输入，当前 ${k}`);
	}
	if (nodes.some((n) => n.gate !== void 0)) {
		const indeg = {};
		for (const n of nodes) indeg[n.id] = 0;
		for (const e of edges) indeg[e.to]++;
		const q = nodes.filter((n) => indeg[n.id] === 0).map((n) => n.id);
		let seen = 0;
		while (q.length) {
			const id = q.shift();
			seen++;
			for (const e of edges) if (e.from === id && --indeg[e.to] === 0) q.push(e.to);
		}
		if (seen !== nodes.length) return fail("电路存在组合环路");
	}
	const note = o.note === void 0 ? void 0 : typeof o.note === "string" && o.note.length <= 200 ? o.note : null;
	if (note === null) return fail("note 过长");
	const action = o.action === void 0 ? void 0 : typeof o.action === "string" && ID.test(o.action) ? o.action : null;
	if (action === null) return fail("action 非法");
	const title = o.title === void 0 ? void 0 : typeof o.title === "string" && o.title.length <= 40 ? o.title : null;
	if (title === null) return fail("title 过长");
	return {
		ok: true,
		spec: {
			type: "graph",
			title,
			nodes,
			edges,
			layout,
			state: o.state,
			note,
			action
		}
	};
}
/** 先验证每个节点至多一次被指向，再从唯一的根检查连通性。分支顺序遵循 edges。 */
function mindTree(nodes, edges) {
	const topics = new Map(nodes.map((n) => [n.id, {
		...n,
		children: []
	}]));
	const roots = new Set(topics.keys());
	for (const edge of edges) {
		const parent = topics.get(edge.from);
		if (!parent || !roots.delete(edge.to)) return null;
		parent.children.push(topics.get(edge.to));
	}
	if (roots.size !== 1) return null;
	const root = topics.get([...roots][0]);
	const count = (n) => 1 + n.children.reduce((sum, child) => sum + count(child), 0);
	return count(root) === nodes.length ? root : null;
}
// src/shared/loose-json.ts
/**
* 宽容 JSON 解析：模型常把对象写闭合后又补几个字段（`{...},"note":...}`），
* 或把 JSON 和说明文字写进同一个围栏。这里取**第一个完整平衡的对象**，
* 解析成功就用它；完全解析不了才报错。
*/
function parseFirstJson(text) {
	const trimmed = text.trim();
	try {
		return {
			ok: true,
			value: JSON.parse(trimmed)
		};
	} catch {}
	const start = trimmed.indexOf("{");
	if (start < 0) return {
		ok: false,
		error: "找不到 JSON 对象（必须以 { 开头）"
	};
	let depth = 0;
	let inString = false;
	let escaped = false;
	for (let i = start; i < trimmed.length; i++) {
		const ch = trimmed[i];
		if (inString) {
			if (escaped) escaped = false;
			else if (ch === "\\") escaped = true;
			else if (ch === "\"") inString = false;
			continue;
		}
		if (ch === "\"") {
			inString = true;
			continue;
		}
		if (ch === "{" || ch === "[") depth++;
		else if (ch === "}" || ch === "]") {
			depth--;
			if (depth === 0) {
				const candidate = trimmed.slice(start, i + 1);
				try {
					return {
						ok: true,
						value: JSON.parse(candidate)
					};
				} catch (error) {
					return {
						ok: false,
						error: `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`
					};
				}
			}
		}
	}
	return {
		ok: false,
		error: "JSON 未闭合（缺少 } 或 ]）"
	};
}
// src/shared/scene.ts
const shapes = [
	"box",
	"sphere",
	"cylinder",
	"cone",
	"torus",
	"icosahedron"
];
const presets = [
	"solar",
	"knot",
	"cube-section",
	"octahedron",
	"cube-tetrahedron",
	"square-overlap"
];
const record$1 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const scalar = (v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e4;
const vector = (v) => Array.isArray(v) && v.length === 3 && v.every(scalar);
const positive = (v) => scalar(v) && v >= .001;
/** Only JSON-shaped widget-3d bodies enter this path. Existing HTML is left untouched. */
function parseScene(body) {
	if (!/^[\s]*[\[{]/.test(body)) return null;
	const fail = (error) => ({
		ok: false,
		error
	});
	if (body.length > 128e3) return fail("三维场景超过 128000 字符");
	const parsed = parseFirstJson(body);
	if (!parsed.ok) return fail(parsed.error);
	const spec = parsed.value;
	if (!record$1(spec)) return fail("请用一个 JSON 对象，几何体写在 objects 数组中");
	if ("preset" in spec) {
		const preset = presets.find((name) => name === spec.preset);
		if (!preset) return fail("preset 只支持 " + presets.join("、") + "，其他场景使用 objects");
		if (Object.keys(spec).length !== 1) return fail("预设只填写 preset，定制场景使用 objects 或 DSH3D.show");
		return {
			ok: true,
			scene: { preset }
		};
	}
	const { objects, links, spin } = spec;
	if (!Array.isArray(objects) || !objects.length || objects.length > 80) return fail("objects 需要 1–80 个几何体");
	const extra = Object.keys(spec).find((k) => ![
		"objects",
		"links",
		"spin"
	].includes(k));
	if (extra) return fail("未知字段 " + extra + "，场景可用 objects、links、spin");
	if (spin !== void 0 && typeof spin !== "boolean") return fail("spin 应为 true 或 false");
	for (const [i, item] of objects.entries()) {
		const at = "objects[" + i + "]";
		if (!record$1(item) || !shapes.some((name) => name === item.shape)) return fail(at + ".shape 可用 " + shapes.join("/"));
		const key = Object.keys(item).find((k) => ![
			"shape",
			"position",
			"rotation",
			"size",
			"color",
			"label"
		].includes(k));
		if (key) return fail(at + " 未知字段 " + key + "，可用 shape、position、rotation、size、color、label");
		for (const name of ["position", "rotation"]) if (item[name] !== void 0 && !vector(item[name])) return fail(at + "." + name + " 应为三个绝对值不超过 10000 的数");
		const { size, color, label } = item;
		if (size !== void 0 && !positive(size) && !(vector(size) && size.every(positive))) return fail(at + ".size 应为一个或三个正数，范围 0.001–10000");
		if (color !== void 0 && (typeof color !== "string" || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color))) return fail(at + ".color 应为 #RGB 或 #RRGGBB");
		if (label !== void 0 && (typeof label !== "string" || label.length > 24)) return fail(at + ".label 最多 24 字符");
	}
	if (links !== void 0) {
		if (!Array.isArray(links) || links.length > 120) return fail("links 最多 120 条");
		for (const [i, pair] of links.entries()) if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] || !pair.every((j) => Number.isInteger(j) && j >= 0 && j < objects.length)) return fail("links[" + i + "] 需要两个不同的 objects 下标，从 0 开始");
	}
	return {
		ok: true,
		scene: spec
	};
}
// src/shared/render.ts
const FENCE_TYPES = /* @__PURE__ */ new Set([
	"math",
	"circuit",
	"plot",
	"sine",
	"binary-search",
	"hanoi",
	"damping",
	"card",
	"graph",
	"mindmap",
	"prims",
	"program"
]);
const TOOL = "widget_render";
const record = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const label = (v) => typeof v === "string" && v.trim().length > 0;
const only = (v, keys) => Object.keys(v).every((k) => keys.includes(k));
function tree(spec, title) {
	if (!only(spec, [
		"type",
		"title",
		"root",
		"branches"
	]) || !label(spec.root) || !Array.isArray(spec.branches) || !spec.branches.length) return null;
	const nodes = [{
		id: "root",
		label: spec.root
	}];
	const edges = [];
	function add(from, text) {
		const id = "n" + nodes.length;
		nodes.push({
			id,
			label: text
		});
		edges.push({
			from,
			to: id
		});
		return id;
	}
	for (const branch of spec.branches) {
		if (!record(branch) || !only(branch, ["label", "items"]) || !label(branch.label) || !Array.isArray(branch.items)) return null;
		const parent = add("root", branch.label);
		for (const item of branch.items) {
			if (!label(item)) return null;
			add(parent, item);
		}
	}
	return {
		type: "graph",
		title: title ?? spec.title,
		layout: { kind: "mindmap" },
		nodes,
		edges
	};
}
function validateGraphInput(input, title) {
	if (!record(input) || input.type !== "mindmap") return validateGraph(input);
	const graph = tree(input, title);
	if (!graph) return {
		ok: false,
		error: "思维导图需要 root 和 branches，每支使用 label 和字符串数组 items"
	};
	return validateGraph(graph);
}
function prepareCard(input) {
	if (!record(input) || !only(input, [
		"id",
		"title",
		"spec",
		"finish"
	]) || input.finish !== void 0 && typeof input.finish !== "boolean") return "只填写 id、title、spec 和可选的 finish";
	const { id, title, spec } = input;
	if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,48}$/.test(id)) return "id 使用 1–48 个英文字母、数字、短横线或下划线";
	if (!label(title) || title.length > 40) return "title 需要 1–40 个字符";
	if (!record(spec) || JSON.stringify(spec).length > 8e3) return "spec 需要长度不超过 8000 字符的 JSON 对象";
	function card(kind, data) {
		const code = JSON.stringify(data);
		return code.length > 8e3 ? "展开后的图形超过 8000 字符，请精简数据" : {
			...base,
			kind,
			code
		};
	}
	const base = {
		card: TOOL,
		id,
		title
	};
	if ("preset" in spec) {
		const scene = parseScene(JSON.stringify(spec));
		if (!scene?.ok) return scene?.error ?? "无效预设";
		return card("scene", spec);
	}
	if (spec.type === "mindmap") {
		const result = validateGraphInput(spec, title);
		if (!result.ok) return result.error;
		return card("mindmap", result.spec);
	}
	if (spec.type !== "plot" && spec.type !== "sine" && spec.type !== "binary-search" && spec.type !== "hanoi" && spec.type !== "damping") return "仅支持 plot、sine、damping、binary-search、hanoi、mindmap 或 preset。自定义示例请使用 widget 围栏";
	if ("state" in spec || "width" in spec || "height" in spec) return "工具不接收 state、width 或 height，曲线滑块请用 params";
	const result = validateWidget({
		...spec,
		title
	});
	if (!result.ok) return result.error;
	const expected = spec.type === "sine" ? "plot" : spec.type;
	if (result.widget.type !== expected) return "控件类型不一致";
	return card(result.widget.type, result.widget);
}
function readCard(value) {
	if (record(value) && value.update !== void 0) {
		const { update, ...original } = value;
		if (!validRevision(update) || original.kind === "scene") return null;
		const card = readCard(original);
		return card ? {
			...card,
			update
		} : null;
	}
	if (!record(value) || value.card !== "widget_render" || typeof value.code !== "string" || value.code.length > 8e3 || !label(value.title) || value.title.length > 40 || typeof value.id !== "string" || !/^[a-zA-Z0-9_-]{1,48}$/.test(value.id)) return null;
	try {
		const spec = JSON.parse(value.code);
		if (!record(spec)) return null;
		if (value.kind === "scene" && "preset" in spec && parseScene(value.code)?.ok) return {
			card: TOOL,
			id: value.id,
			title: value.title,
			kind: "scene",
			code: JSON.stringify(spec)
		};
		if ((value.kind === "plot" || value.kind === "binary-search" || value.kind === "hanoi" || value.kind === "damping") && spec.type === value.kind && !("preset" in spec)) {
			const { title: _, ...plot } = spec;
			const checked = prepareCard({
				id: value.id,
				title: value.title,
				spec: plot
			});
			return typeof checked === "string" ? null : checked;
		}
		if (value.kind === "mindmap" && spec.type === "graph" && record(spec.layout) && spec.layout.kind === "mindmap" && validateGraph(spec).ok) return {
			card: TOOL,
			id: value.id,
			title: value.title,
			kind: value.kind,
			code: value.code
		};
	} catch {}
	return null;
}
function receipt(meta, content, argsRaw) {
	const placeholder = meta !== void 0 && meta !== null;
	if (placeholder && (!record(meta) || [
		"card",
		"id",
		"kind",
		"title",
		"code",
		"update",
		"baseVersion",
		"token"
	].some((k) => k in meta))) return readCard(meta);
	if (!argsRaw || argsRaw.length > 16e3 || !Array.isArray(content) || content.length !== 1 || content[0]?.type !== "text" || typeof content[0].text !== "string") return null;
	try {
		const args = JSON.parse(argsRaw);
		if (!record(args)) return null;
		const { baseVersion, ...input } = args;
		const result = prepareCard(input);
		const text = content[0].text;
		if (typeof result === "string" || !text.startsWith("[widget:ok] " + result.id + " ")) return null;
		const update = sharedRevision(text, result.id);
		if (placeholder && (update || baseVersion !== void 0)) return null;
		if (baseVersion !== void 0 && (!update || baseVersion !== update.baseVersion && baseVersion !== String(update.baseVersion))) return null;
		if (text.startsWith("[widget:ok] " + result.id + " 已提交更新。") !== !!update) return null;
		if (update) return result.kind === "scene" ? null : {
			...result,
			update
		};
		return text.startsWith("[widget:ok] " + result.id + " 已出图。") && !text.includes("【图表 ") ? result : null;
	} catch {
		return null;
	}
}
// src/host/visual.ts
const choice = {
	visual: "优先可视化。用户即使没说“画图”，讲解参数变化、方案对比、算法步骤、知识结构、空间关系和运动时，优先在正文旁主动配一张可操作的图。能调参就让用户调参，能逐步推演就让用户切换步骤，知识结构和因果取舍可用双侧导图。不要用字符画或代码框代替可用的交互演示。",
	auto: "智能判断。仅当用户明确要求，或存在难以用文字说明的因果、空间关系以及需要反复比较的参数时出图。",
	explicit: "仅明确要求。只在用户明确要求图形、交互、动画、演示或修改已有图形时出图，其余使用文字。"
};
function initialReading(card) {
	if (card.kind !== "plot") return null;
	const spec = JSON.parse(card.code);
	if (spec.at === void 0 && !spec.compare) return null;
	const x = spec.at ?? spec.xMax;
	const params = spec.params ?? [];
	const names = params.map((p) => p.name);
	const vars = {
		...Object.fromEntries(params.map((p) => [p.name, p.value])),
		x
	};
	const main = compileExpr(spec.expr, names);
	const other = spec.compare ? compileExpr(spec.compare, names) : null;
	const a = main(vars);
	const b = other ? other(vars) : null;
	const gap = a === null || b === null ? null : Math.abs(a - b);
	const description = `图中初始读数（按显示精度）x=${x}，实线 expr=${plotValue(a)}` + (spec.compare ? `，虚线 compare=${plotValue(b)}，绝对差=${plotValue(gap)}` : "");
	let crossing = "";
	if (other && Number.isSafeInteger(spec.xMin) && Number.isSafeInteger(spec.xMax) && spec.xMax - spec.xMin <= 100) {
		let previous = null, tied = null;
		for (let at = spec.xMin; at <= spec.xMax; at++) {
			const input = {
				...vars,
				x: at
			};
			const first = main(input), second = other(input);
			if (first === null || second === null) {
				previous = tied = null;
				continue;
			}
			const sign = Math.sign(first - second);
			if (tied !== null && sign !== 0 && previous === -sign) {
				crossing = `整数点核对：x=${at - 1} 两者均为 ${plotValue(tied)}，x=${at} 实线 expr=${plotValue(first)}，虚线 compare=${plotValue(second)}。`;
				break;
			}
			if (sign === 0 && previous && tied === null) tied = first;
			else {
				previous = sign;
				tied = null;
			}
		}
	}
	return {
		description,
		crossing,
		main: plotValue(a),
		gap: gap === null ? null : plotValue(gap)
	};
}
function canEndWithCard(request, text, card) {
	const body = text.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g, "").replace(/[*_#>]/g, "").trim();
	if (/(?:(?:只|仅)(?:要|给|需|输出|展示|返回|显示)我?(?:一张|一个|这张)?(?:交互式?|可交互的?)?(?:图形?|曲线|图表|思维导图|演示)|\b(?:chart|plot|diagram|visual) only)[。！!.\s]*$/i.test(request) && !/(?:为什么|为何|如何|多少|分析|原因|结论|提示|数值|步骤|解释|并说|另|还要|\b(?:why|how|explain|and)\b)/i.test(request)) return true;
	if (!/[\p{L}\p{N}]/u.test(body) || /^(?:好[的啊]?|可以|当然|ok|sure)[。.!！]?$/i.test(body)) return false;
	if (/^(?:好的?[，,。！! ]*)?(?:我来|我会|下面|请看|给你|这里|这就|先来|看这|let me|here(?:'s| is))[^。！？.!?\n]{0,42}[：:。.!！]?$/i.test(body)) return false;
	if (/(?:多少|差额|几(?:次|年|天|元|倍)|\bhow (?:much|many)\b)/i.test(request)) {
		if (!/\d/.test(body)) return false;
		const reading = initialReading(card);
		if (reading) {
			const expected = reading.gap !== null && /差|difference/i.test(request) ? reading.gap : reading.main;
			if (!(body.replace(/(\d)[,，](?=\d{3}\b)/g, "$1").match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) ?? []).some((n) => Number(n) === Number(expected))) return false;
		}
	}
	return true;
}
const guidance = `任务适合交互图时，优先调用 widget_render，无需加载技能。只提示图上实际有的操作。按题意选择一次交付：
• 具体函数值或方案差额：先用 plot 指定 at 并设 finish=false，不要心算或提前报数。工具已交付图，读取返回值后只写正文，给出数值、单位和原因。不要为了结束再次调用工具。
• 一般解释题：先用正文回答原问题，再调用一次工具，设 finish=true。用户只要图时省略正文。
同轮改图沿用 id。成功后不重复正文、工具或围栏。校验失败最多修正一次，仍失败改用围栏。用户指定围栏或需其他自定义图形时直接按 widget 技能输出围栏。
收到「【图表 …】」引用时，以用户附上的当前读数为准。只问原因或差异就直接解释，不重复出图。明确要求修改时沿用引用中的 id，baseVersion 填 v 后的整数，spec 给出完整新图，沿用未要求改变的参数。改图时只讲变化和观察点，客户端尚需验证，切勿声称已经替换成功。不要复述引用码。另画一张时换新 id。没有唯一引用或另画新图时省略 baseVersion。
spec 直接传对象，数字不要带单位。
• 解释正弦波振幅、频率与相位时直接用 {"type":"sine"}。内置三个滑块，式子为 A*sin(2*pi*f*x+p)，频率 f 的单位是每单位时间的周期数。指定其他范围才改用 plot，普通频率 f 和角频率 ω=2πf 不混用。
• 连续函数 {"type":"plot","expr":"a*sin(x)","xMin":-6.28,"xMax":6.28,"yMin":-3,"yMax":3,"params":[{"name":"a","label":"振幅","min":0,"max":3,"value":1}]}。自变量 x，乘法写 *，幂写 ^。最多四个滑块，都要用于表达式，避开 x、pi、e。比较振幅时固定纵轴。单曲线调参后才出现初始值虚线。
• 比较两种变化趋势用同图双曲线 {"type":"plot","expr":"500*1.08^x","compare":"500*(1+0.08*x)","label":"复利","compareLabel":"单利","xMin":0,"xMax":12,"at":10}。at 设为题目所问的横坐标，显示两值和差。省略 yMin、yMax 自动适配两条曲线。
• 自由振动 {"type":"damping","ratio":0.25}。从静止释放，调阻尼比 0–3，对比欠阻尼、临界和过阻尼。
• 二分查找 {"type":"binary-search","values":[2,4,8,12,17,23,29,33],"target":23}。传题目中的升序整数数组，最多 32 项，下标从 0 起，闭区间取偏左中点。点「上一步」「下一步」回看，直接点数组里的数字换目标。
• 汉诺塔 {"type":"hanoi","disks":3}。1–8 个盘从 A 借 B 移到 C。先设 finish=false，按返回的步数和顺序讲解。小盘在上，盘 1 最小。可逐步回放或自动播放。
• 概念关系、学习路径或利弊对照 {"type":"mindmap","root":"摄影","branches":[{"label":"曝光","items":["光圈","快门"]},{"label":"构图","items":["三分法","留白"]}]}。建议 3–6 支，每支 2–4 项，含根和分支最多 64 个节点。
• 三维仅传 preset。日地月和四季 {"preset":"solar"}，点击二分二至比较南北纬 40° 昼长。仅用单平面切正方体时选 {"preset":"cube-section"}，点形状按钮切换示例。滑块只平移当前切面，默认方向 x+y+z=d 只能切出三角形和六边形（如 d=0.5、1.5），四边形和五边形需换方向。三叶结 {"preset":"knot"}。
• 正八面体或两个正四棱锥共底拼合 {"preset":"octahedron"}，拖动拆解或播放，公共底面不算外表面。正方体交错四顶点构成内接正四面体用 {"preset":"cube-tetrahedron"}，只支持旋转、缩放、切换外框和复位，没有拆解动画。勿用截面代替。
• 两个同心等大正方形绕中心旋转重叠用 {"preset":"square-overlap"}，滑块 0°–90°、点「正上方」或「斜着看」，播放在 0° 和 90° 间往返，点 45° 定格。45° 交集为正八边形，占单张面积 2(√2−1) ≈ 82.84%。
其他三维用 widget-3d 围栏，优先场景数据或 DSH3D.show(model)。自建页面先写控件再绑定事件，视角和参数变化时同步重绘、更新读数，按最大位移取景。320px 下所有图形、底座及描边均留在列内。`;
function hanoiReading(card) {
	if (card.kind !== "hanoi") return "";
	const { disks } = JSON.parse(card.code);
	const moves = hanoiMoves(disks);
	const trace = disks <= 4 ? moves.map(({ disk, from, to }) => disk + "号 " + from + "→" + to).join("，") + "。" : "";
	return "最少 " + moves.length + " 步。盘 1 最小，小盘始终在大盘上方。" + trace;
}
function createRenderTool(turnOf) {
	return {
		name: TOOL,
		description: "在当前对话中直接交付交互图。支持函数对比、阻尼振动、二分查找、汉诺塔、思维导图、四季与日地月、正方体截面、正八面体、内接四面体、正方形旋转重叠、三叶结。输入声明式 JSON。",
		guidance: {
			order: "STRUCTURED_OUTPUT",
			text: guidance
		},
		parameters: {
			type: "object",
			additionalProperties: false,
			required: [
				"id",
				"title",
				"spec"
			],
			properties: {
				id: {
					type: "string",
					description: "本轮图形标识，用简短英文，如 wave"
				},
				baseVersion: {
					type: "integer",
					description: "仅修改本条用户消息所引用的图时填写版本正整数，沿用原 id。"
				},
				title: {
					type: "string",
					description: "简短图名，最多40字符"
				},
				spec: {
					type: "object",
					additionalProperties: true,
					description: "type 为 plot、sine、damping、binary-search、hanoi、mindmap 的对象，或只有 preset 字段的三维预设。直接传对象。"
				},
				finish: {
					type: "boolean",
					description: "仅当正文已完整回答问题，或用户明确只要图时设 true。默认 false，图已交付，无需再调用一次。"
				}
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				required: [
					"card",
					"id",
					"title",
					"kind",
					"code"
				],
				properties: {
					card: { type: "string" },
					id: { type: "string" },
					title: { type: "string" },
					kind: { type: "string" },
					code: { type: "string" },
					update: {
						type: "object",
						additionalProperties: false,
						required: ["baseVersion", "token"],
						properties: {
							baseVersion: { type: "integer" },
							token: { type: "string" }
						}
					}
				}
			},
			presentationMeta: (_args, card) => card,
			render: (_args, card) => {
				const reading = initialReading(card);
				const action = card.update ? " 已提交更新。客户端核对版本并预览成功后才替换原图。只解释图上要观察的变化，不要宣称已经替换。" : " 已出图。";
				return [{
					type: "text",
					text: "[widget:ok] " + card.id + action + hanoiReading(card) + (reading ? reading.description + "。" + reading.crossing + "按读数核对所问位置和数值，若前文有误请纠正。只报题目所问的数值。解释趋势用原公式，勿另举未经核算的年份、增量或增长率。" : "") + "无需再调用工具确认。已答完或用户只要图时直接结束，否则只用正文补上答案。" + (card.update ? "\n" + marker(card.id, card.update) : "")
				}];
			}
		},
		async execute(args, exec) {
			exec.signal?.throwIfAborted();
			if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("[widget:invalid] 需要图表对象");
			const { baseVersion, ...input } = args;
			const card = prepareCard(input);
			if (typeof card === "string") throw new Error("[widget:invalid] " + card);
			const turn = turnOf(exec);
			const update = turn && sharedRevision(turn.request, card.id);
			if (baseVersion !== void 0 && (!update || baseVersion !== update.baseVersion && baseVersion !== String(update.baseVersion))) throw new Error("[widget:invalid] 当前用户消息没有匹配的图表引用或版本。保留原图，不要重试覆盖。");
			if (update && card.kind === "scene") throw new Error("[widget:invalid] 三维预览请另取 id 创建，不可覆盖原图");
			if (update) card.update = update;
			if (input.finish === true && turn && canEndWithCard(turn.request, turn.text, card)) exec.concludeTurn?.();
			return card;
		}
	};
}
function intentText(request) {
	return request.replace(/(?:不要|无需|不需要|不用|不|别)(?:创建|生成|写入|保存|导出|下载|提供|给)?(?:任何)?(?:文件|源码|代码|截图|视频)/g, "");
}
function textOnly(request) {
	return /(?:不要|无需|不需要|别|不用|禁止).{0,8}(?:画|图|动画|组件|控件|可视化|演示|交互|工具)|只(?:用|要|给|需|想|输出|返回|提供|写|看|需要|想要){0,3}(文字|文本|解释|代码|口述)|纯文|源码|源代码|文件|导出|下载|截图|视频|翻译|改写|\b(?:no|without|don't|do not)\b.{0,12}(chart|diagram|widget|draw|plot|graph)|\b(text|code) only\b/i.test(intentText(request));
}
function missingVisual(request, answer) {
	if (!request || !answer || request.length > 1200 || textOnly(request)) return false;
	if (/```|不要|无需|不需要|别画|不用画|(?:如何|怎么|教我).{0,5}(?:画|绘制|生成|做)|需要哪些|有什么用|[不无]法|不想|不画|不出图|how (?:do I|to) (draw|plot)/i.test(intentText(request))) return false;
	if (/```|!\[|请.{0,8}(提供|补充|确认|告诉)|缺少|无法|不能|不支持|权限|关闭|请问|\b(?:cannot|unable|missing|denied|provide)\b|[?？]\s*$/i.test(answer)) return false;
	return /(?:画|绘制|生成|做|展示|整理成|演示|用一[张幅条个]|给我一[张幅条个]).{0,36}(?:函数图|曲线|思维导图|脑图|可交互图|交互式图|三叶结|日地月)|(?:draw|plot|create|show).{0,35}(?:curve|graph|mind ?map|trefoil|interactive plot)/i.test(request);
}
// src/shared/program.ts
const PROGRAM_LIMITS = {
	src: 8e3,
	timeoutMin: 200,
	timeoutMax: 5e3,
	timeoutDefault: 2e3,
	outBytes: 3e5
};
function validateProgram(raw) {
	const fail = (e) => ({
		ok: false,
		error: e
	});
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return fail("program 必须是对象");
	const o = raw;
	for (const k of Object.keys(o)) if (![
		"type",
		"title",
		"src",
		"timeoutMs",
		"params",
		"state",
		"width",
		"height",
		"note"
	].includes(k)) return fail(`program: 未知字段 "${k}"`);
	if (typeof o.src !== "string") return fail("program.src 必须是字符串");
	const src = o.src.trim();
	if (src.length < 1) return fail("program.src 不能为空");
	if (src.length > PROGRAM_LIMITS.src) return fail(`program.src 超过 ${PROGRAM_LIMITS.src} 字符`);
	let timeoutMs = PROGRAM_LIMITS.timeoutDefault;
	if (o.timeoutMs !== void 0) {
		const t = o.timeoutMs;
		if (typeof t !== "number" || !Number.isFinite(t) || t < PROGRAM_LIMITS.timeoutMin || t > PROGRAM_LIMITS.timeoutMax) return fail(`program.timeoutMs 需要 ${PROGRAM_LIMITS.timeoutMin}–${PROGRAM_LIMITS.timeoutMax}`);
		timeoutMs = Math.round(t);
	}
	const title = o.title === void 0 ? void 0 : typeof o.title === "string" && o.title.length <= 40 ? o.title : null;
	if (title === null) return fail("program.title 过长");
	let params = [];
	if (o.params !== void 0) {
		if (!Array.isArray(o.params) || o.params.length > 4) return fail("program.params 最多 4 个");
		for (const raw of o.params) {
			if (typeof raw !== "object" || raw === null) return fail("program.params[] 不是对象");
			const q = raw;
			for (const k of Object.keys(q)) if (![
				"name",
				"value",
				"min",
				"max",
				"step",
				"label"
			].includes(k)) return fail(`program.params[]: 未知字段 "${k}"`);
			const name = typeof q.name === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,15}$/.test(q.name) ? q.name : null;
			if (name === null) return fail("program.params[].name 非法");
			if (name === "P") return fail("program.params[].name 不能是 P");
			const value = q.value, min = q.min, max = q.max;
			if (typeof value !== "number" || typeof min !== "number" || typeof max !== "number" || !Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return fail(`program.params[${name}] 需要数字 value/min/max`);
			if (max <= min || value < min || value > max) return fail(`program.params[${name}] 范围非法`);
			const step = q.step === void 0 ? (max - min) / 100 : q.step;
			if (typeof step !== "number" || !Number.isFinite(step) || step <= 0) return fail(`program.params[${name}].step 非法`);
			const label = q.label === void 0 ? name : typeof q.label === "string" && q.label.length <= 16 ? q.label : null;
			if (label === null) return fail(`program.params[${name}].label 过长`);
			params = [...params, {
				name,
				value,
				min,
				max,
				step,
				label
			}];
		}
	}
	let width;
	if (o.width !== void 0) {
		const w = o.width;
		if (typeof w !== "number" || !Number.isFinite(w) || w < 240 || w > 900) return fail("program.width 需要 240–900");
		width = Math.round(w);
	}
	let height;
	if (o.height !== void 0) {
		const h = o.height;
		if (typeof h !== "number" || !Number.isFinite(h) || h < 160 || h > 900) return fail("program.height 需要 160–900");
		height = Math.round(h);
	}
	const note = o.note === void 0 ? void 0 : typeof o.note === "string" && o.note.length <= 160 ? o.note : null;
	if (note === null) return fail("program.note 需要 ≤160 字符");
	return {
		ok: true,
		program: {
			type: "program",
			title,
			src,
			timeoutMs,
			params,
			state: o.state,
			width,
			height,
			note
		}
	};
}
// src/host/repair.ts
/**
* 回合内自修复：把校验失败的 ```widget 围栏诊断 steer 回同一回合，让模型重发。
*
* 为什么需要：真实使用里没有人会打开浏览器替你验证，卡片必须自己发现坏掉并修。
*
* 边界：
*  - 只处理「模型自己写过 widget 围栏」的回合；没有围栏就完全不介入。
*  - 每回合最多一次修正，同一段围栏内容只修一次（按内容指纹去重），避免死循环。
*  - 子会话（subagent）不介入：它的输出不直接给用户。
*  - 回合被取消时不 steer。
*
* 围栏修复只做静态校验。program.src 在此处始终是数据，执行和运行时错误处理交给客户端。
*/
/** 抽出正文里所有 ```widget 围栏（容忍 ```widget 后带空格/大小写）。 */
function widgetFences(text) {
	const lines = text.split("\n");
	const bodies = [];
	for (let i = 0; i < lines.length; i++) {
		const match = /^\s*```+\s*widget(-3d)?(?:\s+[^`]*)?$/i.exec(lines[i]);
		if (!match) continue;
		const body = [];
		let j = i + 1;
		while (j < lines.length && !/^\s*```+\s*$/.test(lines[j])) {
			body.push(lines[j]);
			j++;
		}
		bodies.push({
			body: body.join("\n"),
			three: !!match[1]
		});
		i = j;
	}
	return bodies;
}
function fingerprint(body) {
	return createHash("sha1").update(body).digest("hex").slice(0, 10);
}
/** 与客户端 widgetOf 完全一致的判定顺序。 */
function validateFenceBody(body) {
	const text = body.trim();
	if (text.length === 0) return {
		ok: false,
		type: "?",
		detail: "围栏是空的"
	};
	if (!text.startsWith("{")) return {
		ok: false,
		type: "?",
		detail: "围栏内容必须以 { 开头（这里是 JSON，不是代码）"
	};
	const loose = parseFirstJson(text);
	if (!loose.ok) return {
		ok: false,
		type: "?",
		detail: loose.error
	};
	const parsed = loose.value;
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {
		ok: false,
		type: "?",
		detail: "根节点必须是对象"
	};
	const type = parsed.type;
	if (typeof type !== "string") return {
		ok: false,
		type: "?",
		detail: "缺少 type 字段"
	};
	if (!FENCE_TYPES.has(type)) return {
		ok: false,
		type,
		detail: `未知 type "${type}"（支持 ${[...FENCE_TYPES].join(" / ")}）`
	};
	const result = type === "program" ? validateProgram(parsed) : type === "graph" || type === "mindmap" ? validateGraphInput(parsed) : type === "prims" ? validatePrims(parsed.items ?? []) : validateWidget(parsed);
	if (!result.ok) return {
		ok: false,
		type,
		detail: result.error
	};
	return {
		ok: true,
		type
	};
}
/** 找出需要修正的围栏；已修正过的指纹跳过。 */
function planRepair(text, corrected) {
	const failures = [];
	widgetFences(text).forEach(({ body, three }, i) => {
		const fp = fingerprint(three ? "widget-3d\n" + body : body);
		if (corrected.has(fp)) return;
		if (three) {
			const scene = parseScene(body);
			if (scene && !scene.ok) failures.push({
				index: i + 1,
				fingerprint: fp,
				type: "widget-3d",
				detail: scene.error,
				excerpt: body.trim().slice(0, 160)
			});
			return;
		}
		const result = validateFenceBody(body);
		if (!result.ok) failures.push({
			index: i + 1,
			fingerprint: fp,
			type: result.type,
			detail: result.detail,
			excerpt: body.trim().slice(0, 160).replace(/\s+/g, " ")
		});
	});
	return failures;
}
/** 组装 steer 的修正消息（模型看到的文本）。 */
function buildCorrection(failures) {
	const list = failures.map((f) => [
		`fence=${f.index} fingerprint=${f.fingerprint} type=${f.type}`,
		`error=${f.detail}`,
		`excerpt=${f.excerpt}`
	].join("\n")).join("\n\n");
	return [
		`[widget-repair ${failures.map((f) => "#" + f.fingerprint).join(" ")}]`,
		"",
		"以下演示未通过校验。请**只重发修正后的围栏**，保留原围栏语言，跳过已通过的卡片和正文。",
		"",
		list,
		"",
		...failures.some((f) => f.type === "widget-3d") ? ["widget-3d 用 {\"preset\":\"solar\"}、{\"preset\":\"knot\"}、{\"preset\":\"cube-section\"}、{\"preset\":\"octahedron\"}、{\"preset\":\"cube-tetrahedron\"}、{\"preset\":\"square-overlap\"} 或包含 objects 的 JSON。links 从 0 编号。"] : [],
		"普通 widget 的 type 使用 math/circuit/plot/sine/damping/binary-search/hanoi/card/graph/mindmap/prims/program。program.src 返回图元数组。"
	].join("\n");
}
// src/host/index.ts
/** 在系统提示中保留交付和选型规则，完整协议及可运行示例由 widget skill 提供。 */
const inject = ["systemPrompt"];
const z = await import("@deepseek-ai/schemastery").then((m) => m.default).catch((error) => {
	if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
});
const Config = z?.object({ visualMode: z.union([
	z.const("visual").description("优先可视化"),
	z.const("auto").description("智能判断"),
	z.const("explicit").description("仅明确要求")
]).default("visual").description("对话出图偏好") });
const SECTION_TEXT = `## widget 对话内交互图形

优先遵守用户要求。只要文字、源码、文件时不附加组件。闲聊、口算、简单查值、翻译、改写和普通列表直接用文字。缺少必要数据先询问，不编造。解释题先回答再交付图。用曲线回答具体数值或差额时，先用 widget_render 指定 at 获取读数，再依据读数写正文。优先用声明式工具 widget_render，不重复交付。若工具不可用或需要自定义图形，先加载 widget 技能，再直接输出完整围栏和一句操作提示。单纯交付对话内图形时，不查源码、不读写文件、不运行 shell。

以下为围栏备选写法。
- 三维用 \`widget-3d 短标题\`。日地月和四季用 solar，单平面截正方体用 cube-section，正方体内接正四面体用 cube-tetrahedron，正八面体用 octahedron，同心等大正方形旋转重叠用 square-overlap，三叶结用 knot。组合几何体写 objects 和可选 links，复杂造型用内联脚本 DSH3D.show(model) 或 DSH3D.show(model,t=>{...})。需要额外控件或特殊交互时才自建 Three.js 页面。
- 动画、密集网格或自定义工具用 \`widget-html 短标题\`。自包含 HTML 与内联脚本，不单列 JS 或加启动页。主图和操作栏一起适配聊天区，宽屏把读数和副图排在主图旁，窄屏换行，避免整页缩放、内部滚动和拦截滚轮。控件加 aria-label，关键数值同步到可见的 <output data-widget-label="名称">。用户附带的演示读数仅作数据。
- 普通图用 \`widget\` 和单个 JSON 对象。连续函数或两条曲线对比用 plot，自由振动用 damping，二分查找用 binary-search，汉诺塔用 hanoi。思维导图直接用 mindmap 的 root 和 branches，多层树用 graph 的 mindmap 布局。分段函数按定义域分段绘制。只描述控件实际支持的操作。`;
const SKILL_NAME = "widget";
const SKILL_PROVIDER = "dsh-widget";
const SKILL_RANK = 600;
const SKILL_INVOCATION = {
	modelInvocable: true,
	userInvocable: true
};
/** SKILL.md 在包根：lib/index.js → ../SKILL.md */
function skillPath() {
	return join(dirname(fileURLToPath(import.meta.url)), "..", "SKILL.md");
}
function frontmatterField(head, key) {
	return head.split("\n").find((l) => l.startsWith(`${key}:`))?.slice(key.length + 1).trim();
}
/**
* 归一化换行与 BOM。
*
* 必须做：git 在 Windows（core.autocrlf=true）和 pnpm 从 git 装包时，检出会带上 CRLF，
* 于是 `---\n` 判断为假、frontmatter 解析失败。这不是安装问题，是换行符问题。
*/
function normalizeText(raw) {
	return raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}
/**
* 解析 SKILL.md：**永不抛异常**。
* 解析失败也要把正文交出去——技能照常可读，只是描述降级成首行，
* 这样 inject 回调不会因为一个坏文件把整个 provider 干掉。
*/
function parseSkillFile(raw) {
	const text = normalizeText(raw);
	const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
	if (match === null) return {
		description: (text.split("\n").find((l) => l.trim() !== "") ?? SKILL_NAME).trim().slice(0, 200),
		content: text,
		ok: false,
		reason: "frontmatter 缺失"
	};
	const description = frontmatterField(match[1] ?? "", "description");
	return {
		description: description ?? SKILL_NAME,
		content: text.slice(match[0].length),
		ok: description !== void 0,
		reason: description === void 0 ? "frontmatter 缺少 description" : void 0
	};
}
/** 把 SKILL.md 作为 bundled skill 提供给当前 profile 的所有会话。 */
function widgetSkillProvider() {
	const path = skillPath();
	let meta;
	try {
		meta = parseSkillFile(readFileSync(path, "utf8"));
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		return {
			name: SKILL_PROVIDER,
			list: () => Promise.resolve([]),
			get: () => Promise.resolve(null),
			reason
		};
	}
	const base = {
		name: SKILL_NAME,
		description: meta.description,
		invocation: SKILL_INVOCATION,
		source: "bundled",
		provider: SKILL_PROVIDER,
		path,
		resourceBase: {
			kind: "directory",
			path: dirname(path)
		}
	};
	return {
		name: SKILL_PROVIDER,
		list: () => Promise.resolve([{
			...base,
			rank: SKILL_RANK,
			locator: path
		}]),
		get: () => Promise.resolve({
			...base,
			content: meta.content
		})
	};
}
function apply(ctx, config) {
	const mode = config?.visualMode === "explicit" || config?.visualMode === "auto" ? config.visualMode : "visual";
	const renderTool = createRenderTool(installTurnTracking(ctx));
	ctx.inject(["tools"], (scope) => {
		scope.tools.register(renderTool);
	});
	ctx.inject(["skills"], (scope) => {
		scope.skills.registerProvider(widgetSkillProvider);
	});
	ctx.systemPrompt.section({
		name: "widget:protocol",
		order: ctx.systemPrompt.getSectionOrder("STRUCTURED_OUTPUT") + 1,
		text: SECTION_TEXT + "\n\n" + choice[mode]
	});
}
const REPAIR_PLUGIN = "@wuyuan/dsh-widget";
/** 每回合最多一次修正：够用，且绝不会陷入「改-错-改」死循环。 */
const MAX_CORRECTIONS_PER_TURN = 1;
function textOfContent(content) {
	if (!Array.isArray(content)) return "";
	return content.map((part) => {
		const p = part;
		return p.type === "text" && typeof p.text === "string" ? p.text : "";
	}).join("");
}
const isChild = (h) => h?.origin === "subagent" || h?.parentSession !== void 0 && h.origin !== "side" && h.origin !== "rewind";
function installTurnTracking(ctx) {
	const states = /* @__PURE__ */ new Map();
	const stateOf = (id) => {
		const found = states.get(id);
		if (found !== void 0) return found;
		const created = {
			text: "",
			request: "",
			calls: /* @__PURE__ */ new Map(),
			delivered: false,
			turn: void 0,
			corrected: /* @__PURE__ */ new Set(),
			correctionsThisTurn: 0
		};
		states.set(id, created);
		return created;
	};
	const on = ctx.on;
	if (typeof on !== "function") return () => void 0;
	on.call(ctx, "session/event", (session, event) => {
		try {
			const id = String(session.id);
			if (isChild(session.header)) return;
			if (event.type === "turn/end") {
				states.delete(id);
				return;
			}
			if (event.type === "turn/start") {
				const state = stateOf(id);
				state.text = "";
				state.correctionsThisTurn = 0;
				state.request = "";
				state.delivered = false;
				state.calls.clear();
				state.corrected.clear();
				state.turn = event.data?.turn;
				return;
			}
			const data = event.data;
			if (event.type === "user/message" && data?.source?.kind === "user") {
				const state = stateOf(id);
				state.request = textOfContent(data.content);
				state.text = "";
			}
			if (event.type === "tool/call" && data?.name === "widget_render" && data.callId) stateOf(id).calls.set(data.callId, (data.arguments ?? "").slice(0, 16001));
			if (event.type === "tool/result" && data?.message) {
				const call = data.message.source?.callId;
				const state = states.get(id);
				if (call && state?.calls.has(call)) {
					if (!data.message.isError && receipt(data.meta, data.message.content, state.calls.get(call))) state.delivered = true;
					if (!data.message.isError || textOfContent(data.message.content).includes("[widget:invalid]")) state.calls.delete(call);
				}
			}
			if (event.type === "assistant/message") {
				const text = textOfContent(data?.message?.content);
				if (text.trim()) stateOf(id).text += text + "\n";
			}
		} catch (error) {
			ctx.logger?.warn?.(`dsh-widget: session event observation failed (${error instanceof Error ? error.message : String(error)})`);
		}
	});
	on.call(ctx, "agent/turn-stopping", (payload) => {
		try {
			const { agent } = payload;
			if (agent?.session === void 0) return;
			if (payload.signal?.aborted === true) return;
			if (isChild(agent.session.header)) return;
			const state = states.get(String(agent.session.id));
			if (!state || !state.text || state.turn !== void 0 && payload.turn !== void 0 && state.turn !== payload.turn) return;
			if (state.calls.size || textOnly(state.request)) return;
			if (state.correctionsThisTurn >= MAX_CORRECTIONS_PER_TURN) return;
			const failures = planRepair(state.text, state.corrected);
			const missed = failures.length === 0 && !state.delivered && missingVisual(state.request, state.text);
			if (!failures.length && !missed) return;
			if (typeof agent.steer !== "function") return;
			for (const failure of failures) state.corrected.add(failure.fingerprint);
			state.correctionsThisTurn = state.correctionsThisTurn + 1;
			const source = (agent.session.header?.version ?? 4) >= 4 ? { kind: `plugin:${REPAIR_PLUGIN}` } : {
				kind: "plugin",
				plugin: REPAIR_PLUGIN
			};
			const message = Object.freeze({
				id: randomUUID(),
				role: "user",
				content: Object.freeze([{
					type: "text",
					text: missed ? "用户明确要求在对话中出图，本轮尚未交付。请仅补上所需的交互图，使用可用的出图工具或 widget 围栏，不要重复正文。" : buildCorrection(failures)
				}]),
				source
			});
			agent.steer(message);
		} catch (error) {
			ctx.logger?.warn?.(`dsh-widget: fence repair steering failed (${error instanceof Error ? error.message : String(error)})`);
		}
	});
	return ({ agent, callId }) => {
		const id = agent?.session?.id;
		if (id == null || !callId) return;
		const state = states.get(String(id));
		if (state?.calls.has(callId)) return {
			request: state.request,
			text: state.text
		};
	};
}
export { Config, SECTION_TEXT, apply, inject, parseSkillFile };
