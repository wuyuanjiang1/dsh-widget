// A package number is an identity, never an offset into model-supplied data.
// Normalize to ascending pin order once. Only the view chooses left / right.
export type Pin = {n:number;name:string;group:string;detail:string}
export type Pinout = {type:'pinout';chip:string;package:string;title?:string;pins:Pin[]}
type Result = {ok:true;spec:Pinout}|{ok:false;error:string}
const record=(x:unknown):x is Record<string,unknown>=>!!x && typeof x==='object' && !Array.isArray(x)
const short=(x:unknown,n:number):x is string=>typeof x==='string' && !!x.trim() && x.length<=n &&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)
const error=(error:string):Result=>({ok:false,error})

// TI SNAS535H, Fig. 1 (PDIP, top view) and Table 1. PLCC has a different pinout.
// https://www.ti.com/lit/ds/symlink/adc0809-n.pdf#page=2
export const adcSource='https://www.ti.com/lit/ds/symlink/adc0809-n.pdf#page=2'
export const adcBits=[17,14,15,8,18,19,20,21] as const
export const isAdc=(chip:string)=>/^ADC0809(?:-N)?$/i.test(chip)
function adcPins() {
  const pins:Pin[]=[]
  function add(n:number,name:string,group:string,detail:string) {pins.push({n,name,group,detail})}
  const data='数据与使能'
  adcBits.forEach((n,i)=>add(n,'D'+i,data,(i===0?'最低位。':i===7?'最高位。':'')+
    '输出权重 '+2**i+'。等待本次转换完成，OE 为高时读取八位数据。'))
  const inputs=[26,27,28,1,2,3,4,5]
  inputs.forEach((n,i)=>add(n,'IN'+i,'模拟输入','地址 C、B、A 取 '+i.toString(2).padStart(3,'0')+
    '，用 ALE 锁存。转换期间保持模拟输入稳定。'))
  const addresses=['A','B','C']
  addresses.forEach((a,i)=>add(25-i,'ADD '+a,'通道地址','地址位 '+a+' 的权重是 '+2**i+
    '。按 C、B、A 读通道号，000 选择 IN0，111 选择 IN7。'))
  add(6,'START','启动与锁存','上升沿复位逐次逼近寄存器，下降沿启动转换。再次启动会中断当前转换。')
  add(7,'EOC','转换结束','启动后等待 EOC 变低再变高，确认本次转换已经完成。')
  add(9,'OE',data,'高电平使能数据输出，低电平时数据端为高阻态。')
  add(10,'CLOCK','时钟','外部时钟输入。频率及脉宽需符合数据手册中的时序要求。')
  add(11,'VCC','电源与基准','芯片电源正端，典型工作电源为 5 V。')
  add(12,'REF+','电源与基准','设定转换范围的上端。例如 0 至 5 V 量程的正基准为 5 V。')
  add(13,'GND','电源与基准','芯片公共地。信号源、基准和数字接口应有共同的参考地。')
  add(16,'REF−','电源与基准','设定转换范围的下端。例如 0 至 5 V 量程的负基准为 0 V。')
  add(22,'ALE','启动与锁存','上升沿锁存通道地址 A、B、C。先设置地址，再按时序锁存并启动转换。')
  return pins
}

export function validatePinout(input:unknown):Result {
  if (!record(input) || input.type!=='pinout' ||
      Object.keys(input).some(k=>!['type','title','chip','package','pins'].includes(k)) ||
      !short(input.chip,32) || !short(input.package,16) ||
      input.title!==undefined && !short(input.title,80)) return error('引脚图需要 chip、package，可选 title 和 pins')
  const chip=input.chip.trim(), pkg=input.package.trim().toUpperCase()
  const size=Number(/^P?DIP-([1-9]\d?)$/.exec(pkg)?.[1])
  if (!Number.isInteger(size)||size<4||size>64||size%2!==0) return error('仅支持 DIP 或 PDIP 顶视图，如 DIP-8，脚数为 4–64 的偶数')
  const builtin=isAdc(chip)
  if (builtin && (size!==28 || input.pins!==undefined))
    return error('ADC0809-N 预设仅支持 PDIP-28，省略 pins，勿套用其他封装')
  const rows=builtin?adcPins():input.pins
  if (!Array.isArray(rows) || rows.length!==size) return error('请提供 '+size+' 个引脚，含 n、name、group、detail')
  const pins:Pin[]=[],seen=new Set<number>()
  for (const item of rows) {
    if (!record(item) || typeof item.n!=='number' || !Number.isInteger(item.n) ||
        item.n<1 || item.n>size || seen.has(item.n)) return error('脚号 n 应为 1 到 '+size+' 的整数，各出现一次')
    if (Object.keys(item).some(k=>!['n','name','group','detail'].includes(k)) ||
        !short(item.name,24) || !short(item.group,16) || !short(item.detail,160))
      return error('每脚仅填 n、name（1–24 字）、group（1–16 字）、detail（1–160 字）')
    seen.add(item.n)
    pins.push({n:item.n,name:item.name.trim(),group:item.group.trim(),detail:item.detail.trim()})
  }
  if (new Set(pins.map(p=>p.group)).size>12) return error('请将引脚归并为最多 12 组')
  pins.sort((a,b)=>a.n-b.n)
  return {ok:true,spec:{type:'pinout',chip:builtin?'ADC0809-N':chip,package:builtin?'PDIP-28':pkg,
    ...(typeof input.title==='string'?{title:input.title.trim()}:{}),pins}}
}
