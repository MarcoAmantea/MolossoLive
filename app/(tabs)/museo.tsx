import {useEffect} from 'react';
import {useReviewAfterGame} from '@/lib/reviews';
import {ReadingText} from '@/components/Reading';
import {todayRome,useFan} from '@/lib/fan';
import { useReducer, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Browser from 'expo-web-browser';
import { ArrowUpRight, Check, ChevronDown, ChevronUp, Crown, RotateCcw, Trophy, X } from 'lucide-react-native';
import {Memories} from '@/components/arena/Memories';
import { Arena } from '@/components/arena/Arena';
import { s } from '@/components/Stadium';
import { colors, gradients, surfaces, typography } from '@/constants/theme';
import { grade, newQuiz, questionAt, milestones, questions, quizReducer } from '@/lib/museum';

function Quiz() {
  const [round,dispatch] = useReducer(quizReducer,undefined,newQuiz);
  const {index,choice,score}=round;
  const question = questionAt(round);
  useReviewAfterGame(!question);
  const {change}=useFan();
  useEffect(()=>{if(!question)void change('complete',{task:'quiz',day:todayRome()})},[!!question,change]);
  const answered = choice!==null;
  const [failed,setFailed]=useState(false);
  return <LinearGradient colors={['#361117','#1B1316','#151314']} style={[s.card,c.quiz]}>
    <View style={s.row}>
      <Trophy size={22} color={colors.gold}/>
      <Text accessibilityRole="header" style={[s.title,s.flex,{fontSize:21}]}>Quiz del Molosso</Text>
    </View>
    {question ? <>
      <View style={s.row}>
        <Text style={[s.meta,s.flex]}>Domanda {index+1} di {questions.length}</Text>
        <Text style={[s.label,s.gold]}>{score} / {questions.length}</Text>
      </View>
      <View style={c.progress}>{questions.map((_,i)=><View key={i} style={[c.segment,i<index && c.past,i===index && c.current]}/>)}</View>
      <ReadingText accessibilityLiveRegion="polite" style={c.prompt}>{question.prompt}</ReadingText>
      {question.choices.map((label,i)=>{
        const correct = answered && i===question.answer;
        const wrong = choice===i && !correct;
        return <Pressable key={label} onPress={()=>dispatch({type:'pick',choice:i})}
          accessibilityRole="button" disabled={answered} accessibilityState={{selected:choice===i,disabled:answered}}
          style={({pressed})=>[s.row,c.option,pressed && c.pressed,correct && c.correct,wrong && c.wrong]}>
          <Text style={c.letter}>{'ABCD'[i]}</Text>
          <ReadingText style={[s.flex,s.label]}>{label}</ReadingText>
          {correct && <Check size={19} color="#70F3A9"/>}
          {wrong && <X size={19} color="#FF8894"/>}
        </Pressable>;
      })}
      {answered && <View style={{gap:10}}>
        <Text style={[s.label,s.gold]} accessibilityLiveRegion="polite">{choice===question.answer?'Risposta esatta!':'La risposta è '+question.choices[question.answer]+'.'}</Text>
        <ReadingText style={s.body}>{question.fact}</ReadingText>
        <Pressable accessibilityRole="link" style={s.row} onPress={()=>{
          void Browser.openBrowserAsync(question.source).catch(()=>setFailed(true));
        }}>
          <Text style={s.meta}>{failed?'Fonte non disponibile':question.year+' · '+(question.source.includes('archivio')?'Archivio Nocerina':'Nocerina 1910')}</Text>
          <ArrowUpRight size={14} color="#E5DADD"/>
        </Pressable>
        <Pressable style={surfaces.action} accessibilityRole="button" onPress={()=>{setFailed(false);dispatch({type:'next'})}}>
          <Text style={s.label}>{index===questions.length-1 ? 'Scopri il tuo grado' : 'Prossima domanda'}</Text>
        </Pressable>
      </View>}
    </> : <View style={c.result}>
      <LinearGradient colors={gradients.metallic} style={c.medal}><Crown size={40} color="#4E200B"/></LinearGradient>
      <Text style={c.kicker}>IL TUO GRADO</Text>
      <Text style={[s.title,s.gold,c.center]} accessibilityLiveRegion="polite">{grade(score)}</Text>
      <Text style={s.body}>{score} risposte corrette su {questions.length}</Text>
      <Pressable style={surfaces.action} accessibilityRole="button" onPress={()=>dispatch({type:'reset',round:newQuiz()})}>
        <RotateCcw color="white" size={18}/><Text style={s.label}>Gioca ancora</Text>
      </Pressable>
    </View>}
  </LinearGradient>;
}

function Chapter({event,reverse}:{event:typeof milestones[number];reverse:boolean}) {
  const [expanded,setExpanded] = useState(false);
  const [failed,setFailed] = useState(false);
  const arrow = expanded ? <ChevronUp size={16} color={colors.gold}/> : <ChevronDown size={16} color="#C8B3B7"/>;
  return <View style={c.chapter}>
    <Pressable accessibilityRole="button" accessibilityState={{expanded}} accessibilityLabel={event.year+' · '+event.title}
      onPress={()=>setExpanded(!expanded)} style={[c.chapterHeading,reverse && c.reverse]}>
      <View style={[c.half,{alignItems:reverse?'flex-start':'flex-end'}]}>
        <Text style={[c.year,expanded && s.gold]}>{event.year}</Text>
      </View>
      <View style={c.nodeArea}>
        <View style={[c.node,expanded && {backgroundColor:colors.gold}]}/>
      </View>
      <View style={c.half}>
        <View style={[c.titleCard,expanded && c.openCard]}>
          <Text style={[s.label,c.center]}>{event.title}</Text>
          {arrow}
        </View>
      </View>
    </Pressable>
    {expanded && <View style={[s.card,c.detail]}>
      <ReadingText style={s.body}>{event.text}</ReadingText>
      <Pressable accessibilityRole="link" style={s.row} onPress={()=>{
        setFailed(false);
        void Browser.openBrowserAsync(event.source).catch(()=>setFailed(true));
      }}>
        <Text style={[s.flex,s.label,s.gold]}>{event.source.includes('archivionocerina')?'Archivio Nocerina':
          event.source.includes('nocerinalive')?'NocerinaLive':event.source.includes('stadio')?'Lo stadio · Nocerina 1910':'Storia · Nocerina 1910'}</Text>
        <ArrowUpRight size={17} color={colors.gold}/>
      </Pressable>
      {failed && <Text style={s.meta}>Fonte non raggiungibile. Verifica la connessione.</Text>}
    </View>}
  </View>;
}

export default function Museo() {
  return <Arena quiz={<Quiz/>} history={<>
    <Anniversary/>
    <Memories/>
    <View style={c.heading}>
      <Text style={c.kicker}>ARCHIVIO ROSSONERO</Text>
      <Text style={[s.title,c.center]} accessibilityRole="header">Dal 1910 a oggi</Text>
      <Text style={[s.meta,c.center]}>Tocca una tappa per leggerne la storia.</Text>
    </View>
    <View>
      <View pointerEvents="none" style={c.spine}/>
      {milestones.map((event,i)=><Chapter key={event.year} event={event} reverse={i%2===1}/>)}
    </View>
  </>}/>;
}

const c=StyleSheet.create({
  quiz:{borderColor:'#713238',gap:10},
  progress:{flexDirection:'row',gap:2,marginBottom:6},
  segment:{flex:1,borderRadius:4,height:4,backgroundColor:'#55363C'},
  past:{backgroundColor:'#ED2949'},
  current:{backgroundColor:colors.gold},
  prompt:{color:'white',fontSize:20,fontWeight:'800',lineHeight:27,marginBottom:3},
  option:{borderWidth:1,borderColor:'#49383D',backgroundColor:'#241F22',padding:12,borderRadius:15,minHeight:52},
  letter:{fontSize:13,fontWeight:'900',color:'#EDD3D8',minWidth:24},
  correct:{backgroundColor:'#123025',borderColor:'#44CB8B'},
  wrong:{backgroundColor:'#3B141B',borderColor:'#D7354A'},
  pressed:{opacity:0.72},
  result:{alignItems:'center',gap:12,paddingVertical:10},
  medal:{width:80,height:80,borderRadius:40,alignItems:'center',justifyContent:'center'},
  kicker:{...typography.eyebrow,letterSpacing:2,color:'#FCD484',textAlign:'center'},
  heading:{paddingTop:12,gap:5},
  center:{textAlign:'center'},
  spine:{position:'absolute',top:0,bottom:0,width:6,left:'50%',marginLeft:-3,backgroundColor:'#050505',borderLeftWidth:3,borderColor:'#DA1433'},
  chapter:{paddingVertical:8,gap:12},
  chapterHeading:{flexDirection:'row',alignItems:'center'},
  reverse:{flexDirection:'row-reverse'},
  half:{flex:1,minWidth:0},
  year:{color:'#F4EBDF',fontWeight:'900',fontSize:28,letterSpacing:-1,fontVariant:['tabular-nums']},
  nodeArea:{width:36,alignItems:'center'},
  node:{width:16,height:16,borderRadius:8,borderWidth:3,borderColor:'#240C10',backgroundColor:'#FB3554'},
  titleCard:{borderWidth:1,borderColor:'#452B31',backgroundColor:'#1E171A',borderRadius:16,alignItems:'center',paddingHorizontal:6,paddingVertical:10,gap:5},
  openCard:{backgroundColor:'#37221A',borderColor:'#B78339'},
  detail:{backgroundColor:'#191618',borderColor:'#6C4A32'},
});
function Anniversary(){
  const item=[
    ['02-01',1910,'https://www.nocerina.it/storia/'],
    ['11-01',1914,'https://www.nocerina.it/storia/'],
    ['06-18',1978,'https://www.legapro.it/gemellaggio-tifosi-nocerina-catanzaro/'],
    ['04-23',2011,'https://www.legapro.it/la-nocerina-espugna-foggia-e-torna-in-b/']
  ] as const;
  const found=item.find(e=>e[0]===todayRome().slice(5));
  const m=milestones.find(m=>m.year===found?.[1]);
  if(!m||!found)return null;
  return <Pressable style={s.card} accessibilityRole="link" onPress={()=>void Browser.openBrowserAsync(found[2])}>
    <Text style={c.kicker}>ACCADDE OGGI  ·  {m.year}</Text>
    <Text style={s.title}>{m.title}</Text>
    <Text style={s.body}>{m.text}</Text><Text style={s.gold}>Leggi la fonte ↗</Text>
  </Pressable>
}
