import streamlit as st
import requests
import json
from datetime import datetime

import os

API_BASE_URL = "http://127.0.0.1:8000"


st.set_page_config(
    page_title="企业助手",
    page_icon="",
    # 布局
    layout="wide",
    # 控制的是侧边栏的状态
    initial_sidebar_state="expanded",
    menu_items={},
)



def save_messages():
    if st.session_state["current_session"]:
        session_data = {
            "messages": st.session_state["messages"],
            "current_time": st.session_state["current_session"],
        }
        if not os.path.exists("sessions"):
            os.mkdir("sessions")
        with open(
            f"sessions/{st.session_state['current_session']}.json",
            "w",
            encoding="utf-8",
        ) as f:
            json.dump(session_data, f, ensure_ascii=False, indent=2)

def load_sessions():
    session_list=[]

    if os.path.exists("sessions"):
        file_list=os.listdir("sessions")
        for filename in file_list:
            if filename.endswith(".json"):
                session_list.append(filename[:-5])
    return session_list

def load_session(session_name):
    try:
        if os.path.exists(f"sessions/{session_name}.json"):
            with open(f"sessions/{session_name}.json","r",encoding="utf-8") as f:
                session_data=json.load(f)
                st.session_state["messages"]=session_data["messages"]
                st.session_state["current_session"]=session_data["current_time"]
    except Exception:
        st.error("加载历史会话失败")

def del_session(session_name):
    try:
        if os.path.exists(f"sessions/{session_name}.json"):
            os.remove(f"sessions/{session_name}.json")
            if st.session_state["current_session"]==session_name:
                st.session_state["messages"]=[]
                st.session_state["current_session"] = datetime.now().strftime("%Y-%m-%d %H-%M-%S")

    except Exception:
        st.error("加载历史会话失败")


if "messages" not in st.session_state:
    st.session_state["messages"] = []

if "current_session" not in st.session_state:
    st.session_state["current_session"] = datetime.now().strftime("%Y-%m-%d %H-%M-%S")

for message in st.session_state["messages"]:
    st.chat_message(message["role"]).write(message["content"])

with st.sidebar:
    if st.button("新建会话", width="stretch"):
        if st.session_state["messages"]:
            save_messages()
            st.session_state["messages"]=[]
            st.session_state["current_session"] = datetime.now().strftime("%Y-%m-%d %H-%M-%S")
            save_messages()
            st.rerun()
    st.text("历史会话")
    session_list=load_sessions()
    for session in session_list:
        col1,col2=st.columns([4,1])
        with col1:
            if st.button(session,width="stretch",key=f"load_{session}",type="primary" if session==st.session_state["current_session"] else "secondary"):
                load_session(session)
                st.rerun()
        with col2:
            if st.button("删",width="content",key=f"delete_{session}"):
                del_session(session)
                st.rerun()


prompt = st.chat_input()

if prompt:
    st.chat_message("user").write(prompt)
    st.session_state["messages"].append({"role": "user", "content": prompt})

    try:
        response = requests.post(
            f"{API_BASE_URL}/api/chat",
            json={"message": st.session_state["messages"]},
            stream=True,
        )
        response.raise_for_status()
        print(response.iter_lines())
        full_response = [""]
        response_message = st.empty()
        for line in response.iter_lines(decode_unicode=True):
            if line and line.startswith("data: "):
                data = json.loads(line[6:])
                if "content" in data:
                    chunk = data["content"]
                    full_response[0] += chunk
                    response_message.chat_message("ai").write(full_response[0])

        st.session_state["messages"].append({"role": "ai", "content": full_response[0]})
        save_messages()
        st.rerun()

    except requests.exceptions.RequestException as e:
        st.error(f"请求失败: {str(e)}")
