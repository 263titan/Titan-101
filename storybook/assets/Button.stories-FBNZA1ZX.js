import{j as r}from"./jsx-runtime-D_zvdyIk.js";import{r as y}from"./index-BFQ_Q9OP.js";const v={primary:"bg-[var(--titan-brand)] text-white hover:opacity-90 active:opacity-80 border-transparent",secondary:"bg-[var(--titan-bg-raised)] text-[var(--titan-text)] border-[var(--titan-border)] hover:bg-[var(--titan-bg-overlay)]",ghost:"bg-transparent text-[var(--titan-text)] border-transparent hover:bg-[var(--titan-bg-raised)]",danger:"bg-[var(--titan-error)] text-white hover:opacity-90 active:opacity-80 border-transparent",success:"bg-[var(--titan-success)] text-white hover:opacity-90 active:opacity-80 border-transparent"},W={xs:"h-6  px-2   text-[11px] gap-1   rounded",sm:"h-7  px-2.5 text-[12px] gap-1.5 rounded",md:"h-8  px-3   text-[13px] gap-2   rounded-md",lg:"h-10 px-4   text-[14px] gap-2   rounded-md"},f=y.forwardRef(({variant:e="secondary",size:s="md",loading:a=!1,icon:n,iconRight:t,fullWidth:b=!1,children:o,className:S="",disabled:j,...w},D)=>{const L=j||a;return r.jsxs("button",{ref:D,disabled:L,className:["inline-flex items-center justify-center font-medium border","transition-all duration-150 select-none cursor-pointer","focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)] focus:ring-offset-1","disabled:opacity-50 disabled:cursor-not-allowed",v[e],W[s],b?"w-full":"",S].join(" "),...w,children:[a?r.jsx(k,{size:s==="lg"?16:12}):n?r.jsx("span",{className:"shrink-0",children:n}):null,o&&r.jsx("span",{children:o}),!a&&t&&r.jsx("span",{className:"shrink-0 ml-auto",children:t})]})});f.displayName="Button";const N=y.forwardRef(({size:e="md",variant:s="ghost",label:a,children:n,className:t="",...b},o)=>r.jsx("button",{ref:o,"aria-label":a,title:a,className:["inline-flex items-center justify-center border rounded","transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--titan-brand)]","disabled:opacity-50 disabled:cursor-not-allowed",v[s],e==="xs"?"w-6 h-6":e==="sm"?"w-7 h-7":e==="lg"?"w-10 h-10":"w-8 h-8",t].join(" "),...b,children:n}));N.displayName="IconButton";function k({size:e=14}){return r.jsxs("svg",{width:e,height:e,viewBox:"0 0 24 24",className:"animate-spin",fill:"none",stroke:"currentColor",strokeWidth:2.5,children:[r.jsx("circle",{cx:"12",cy:"12",r:"10",strokeOpacity:.25}),r.jsx("path",{d:"M12 2a10 10 0 0 1 10 10",strokeLinecap:"round"})]})}const G={title:"Atoms/Button",component:f,tags:["autodocs"],argTypes:{variant:{control:"select",options:["primary","secondary","ghost","danger","success"]},size:{control:"select",options:["xs","sm","md","lg"]},loading:{control:"boolean"},disabled:{control:"boolean"},fullWidth:{control:"boolean"}}},c={args:{children:"Primary",variant:"primary"}},i={args:{children:"Secondary",variant:"secondary"}},d={args:{children:"Ghost",variant:"ghost"}},l={args:{children:"Danger",variant:"danger"}},u={args:{children:"Success",variant:"success"}},p={args:{children:"Small",size:"sm"}},m={args:{children:"Large",size:"lg"}},g={args:{children:"Loading...",loading:!0}},h={args:{children:"Disabled",disabled:!0}},x={args:{children:"Full Width",fullWidth:!0}};c.parameters={...c.parameters,docs:{...c.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Primary',
    variant: 'primary'
  }
}`,...c.parameters?.docs?.source}}};i.parameters={...i.parameters,docs:{...i.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Secondary',
    variant: 'secondary'
  }
}`,...i.parameters?.docs?.source}}};d.parameters={...d.parameters,docs:{...d.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Ghost',
    variant: 'ghost'
  }
}`,...d.parameters?.docs?.source}}};l.parameters={...l.parameters,docs:{...l.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Danger',
    variant: 'danger'
  }
}`,...l.parameters?.docs?.source}}};u.parameters={...u.parameters,docs:{...u.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Success',
    variant: 'success'
  }
}`,...u.parameters?.docs?.source}}};p.parameters={...p.parameters,docs:{...p.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Small',
    size: 'sm'
  }
}`,...p.parameters?.docs?.source}}};m.parameters={...m.parameters,docs:{...m.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Large',
    size: 'lg'
  }
}`,...m.parameters?.docs?.source}}};g.parameters={...g.parameters,docs:{...g.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Loading...',
    loading: true
  }
}`,...g.parameters?.docs?.source}}};h.parameters={...h.parameters,docs:{...h.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Disabled',
    disabled: true
  }
}`,...h.parameters?.docs?.source}}};x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
  args: {
    children: 'Full Width',
    fullWidth: true
  }
}`,...x.parameters?.docs?.source}}};const P=["Primary","Secondary","Ghost","Danger","Success","Small","Large","Loading","Disabled","FullWidth"];export{l as Danger,h as Disabled,x as FullWidth,d as Ghost,m as Large,g as Loading,c as Primary,i as Secondary,p as Small,u as Success,P as __namedExportsOrder,G as default};
