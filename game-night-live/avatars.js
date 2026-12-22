/* Characters shared by the big screen and the phones. Head is a circle of radius 10 at 0,0. */
const AVC=(x,y,r)=>`M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
// each part: [path, fill, stroke]
const AVATARS=[
 {n:'Bun',back:[[AVC(0,-13,5),'#e9e9f5'],['M-11.5 2A11.5 12 0 0 1 11.5 2Z','#e9e9f5']],front:[['M-10 -1A10 10 0 0 1 10 -1Q5 -7.5 0 -8.5Q-5 -7.5 -10 -1Z','#e9e9f5'],[AVC(0,-5,1.4),'#e0202c'],[AVC(-10.6,5,1.8),'#ffd23f'],[AVC(10.6,5,1.8),'#ffd23f']]},
 {n:'Moustache',back:[[AVC(-10,-2,3.4),'#fff'],[AVC(10,-2,3.4),'#fff']],front:[[AVC(-4,-1,3.7),null,'#222'],[AVC(4,-1,3.7),null,'#222'],['M0 3Q-4 .8 -8 4.8Q-3.5 6.6 0 4.7Q3.5 6.6 8 4.8Q4 .8 0 3Z','#fff']]},
 {n:'Pagdi',back:[],front:[['M-11.8 -3Q-13.5 -16 0 -17Q13.5 -16 11.8 -3Q0 -9.5 -11.8 -3Z','#ff5a36'],['M-11 -7Q0 -16 9 -14.5M-8 -13Q3 -13 11.6 -6',null,'#ffd23f'],[AVC(0,-10.5,2.1),'#fff'],['M0 3Q-4 1.4 -9 2Q-5 5.6 0 4.6Q5 5.6 9 2Q4 1.4 0 3Z','#3a1d0a']]},
 {n:'Pigtails',back:[[AVC(-13,1,4.6),'#a8592e'],[AVC(13,1,4.6),'#a8592e'],['M-11.3 1A11.3 12 0 0 1 11.3 1Z','#a8592e']],front:[['M-10 -2A10 10 0 0 1 10 -2Q4 -4 0 -8Q-4 -4 -10 -2Z','#a8592e'],[AVC(-10.6,-2.5,1.9),'#ff4b3e'],[AVC(10.6,-2.5,1.9),'#ff4b3e']]},
 {n:'Cricketer',back:[],front:[['M-10.6 -4Q-10.5 -14.5 0 -14.5Q10.5 -14.5 10.6 -4Z','#2f7bff'],['M-3 -6.4H15Q17.5 -4 14 -3.4H-3Z','#1d55c4'],[AVC(0,-10.5,1.8),'#ffd23f']]},
 {n:'Curly',back:[[AVC(-10,-5,4.6),'#c06a22'],[AVC(10,-5,4.6),'#c06a22'],[AVC(-6,-11,5),'#c06a22'],[AVC(6,-11,5),'#c06a22'],[AVC(0,-13,5),'#c06a22']],front:[]},
 {n:'Crown',back:[],front:[['M-9.4 -5.5L-10.5 -17L-5 -11.5L0 -18.5L5 -11.5L10.5 -17L9.4 -5.5Q0 -9.5 -9.4 -5.5Z','#ffc61a'],[AVC(0,-11,1.5),'#ff4fb0'],[AVC(-6,-9,1.1),'#46e3ff'],[AVC(6,-9,1.1),'#46e3ff']]},
 {n:'Cool',back:[['M-11 -3L-12 -12L-7 -10L-5 -17L0 -12L5 -17L7 -10L12 -12L11 -3Z','#f4f0ff']],front:[['M-9.6 -4H9.6Q9 3 4.6 3Q.8 3 0 -1Q-.8 3 -4.6 3Q-9 3 -9.6 -4Z','#111','#fff']]}
];
function avatarSVG(i,color,size){const a=AVATARS[i]||AVATARS[0],p=s=>`<path d="${s[0]}" fill="${s[1]||'none'}" stroke="${s[2]||'#000'}" stroke-width="${s[2]?1.2:.6}"/>`;
 return `<svg viewBox="-18 -20 36 32" width="${size||'100%'}" aria-hidden="true">${a.back.map(p).join('')}<circle r="10" fill="${color}"/><circle cx="-4" cy="-1" r="2.6" fill="#fff"/><circle cx="4" cy="-1" r="2.6" fill="#fff"/><circle cx="-4" cy="-1" r="1.3"/><circle cx="4" cy="-1" r="1.3"/><path d="M-3.6 5.2Q0 8.6 3.6 5.2" fill="none" stroke="#000" stroke-width="1.3" stroke-linecap="round"/>${a.front.map(p).join('')}</svg>`}
