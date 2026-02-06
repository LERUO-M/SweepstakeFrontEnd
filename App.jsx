// src/App.jsx
import { useState, useEffect, useCallback } from 'react';
import { ethers } from 'ethers';
import { CONTRACT_ADDRESS, ABI } from './constants';
import './App.css';

function App() {
  const [provider, setProvider] = useState(null);
  const [contract, setContract] = useState(null);
  const [account, setAccount] = useState(null);
  const [isOwner, setIsOwner] = useState(false);
  
  // Pool Data
  const [roundId, setRoundId] = useState('-');
  const [minContribution, setMinContribution] = useState('-');
  const [roundEndTime, setRoundEndTime] = useState('-');
  const [poolStatus, setPoolStatus] = useState('Loading...');
  const [canDistribute, setCanDistribute] = useState(false);
  
  // Inputs & UI State
  const [ethAmount, setEthAmount] = useState('');
  const [status, setStatus] = useState({ message: '', type: '' }); // type: 'error' | 'success' | 'info'
  const [isLoading, setIsLoading] = useState(false);

  const refreshData = useCallback(async () => {
    if (!contract) return;

    try {
      const rId = await contract.roundId();
      const minContrib = await contract.MIN_CONTRIBUTION();
      const rStart = await contract.roundStart();
      const duration = await contract.ROUND_DURATION();
      const ownerAddress = await contract.owner();
      const distributeAllowed = await contract.canDistribute();

      setRoundId(rId.toString());
      setMinContribution(ethers.utils.formatEther(minContrib) + " ETH");
      setCanDistribute(distributeAllowed);
      
      if (account) {
        setIsOwner(account.toLowerCase() === ownerAddress.toLowerCase());
      }

      if (rStart.eq(0)) {
        setRoundEndTime("Waiting for first participant");
        setPoolStatus("Open (Idle)");
      } else {
        const endTime = rStart.add(duration);
        const endDate = new Date(endTime.mul(1000).toNumber());
        setRoundEndTime(endDate.toLocaleString());

        const now = Math.floor(Date.now() / 1000);
        if (now >= endTime.toNumber()) {
          setPoolStatus("Closed (Ready to Distribute)");
        } else {
          setPoolStatus("Open");
        }
      }
    } catch (error) {
      console.error("Error fetching data:", error);
    }
  }, [contract, account]);

  // Initialize Provider & Contract
  useEffect(() => {
    if (window.ethereum) {
      const newProvider = new ethers.providers.Web3Provider(window.ethereum);
      setProvider(newProvider);
      
      // Listen for account changes
      window.ethereum.on('accountsChanged', (accounts) => {
        if (accounts.length > 0) {
          setAccount(accounts[0]);
        } else {
          setAccount(null);
          setContract(null);
        }
      });
    }
  }, []);

  // Initialize Contract when Account/Provider changes
  useEffect(() => {
    if (provider && account) {
      const signer = provider.getSigner();
      const newContract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
      setContract(newContract);
    }
  }, [provider, account]);

  // Poll for data updates
  useEffect(() => {
    if (contract) {
      refreshData();
      const interval = setInterval(refreshData, 10000); // Refresh every 10s

      // Event Listener for Winner
      const onRewardDistributed = (recipient, amount, rId) => {
        const val = ethers.utils.formatEther(amount);
        setStatus({
          message: `🎉 Round ${rId} Winner: ${recipient} (${val} ETH) 🎉`,
          type: 'success'
        });
        refreshData();
      };

      contract.on("RewardDistributed", onRewardDistributed);

      return () => {
        clearInterval(interval);
        contract.off("RewardDistributed", onRewardDistributed);
      };
    }
  }, [contract, refreshData]);

  const connectWallet = async () => {
    if (!provider) {
      alert("Please install MetaMask!");
      return;
    }
    try {
      const accounts = await provider.send("eth_requestAccounts", []);
      setAccount(accounts[0]);
    } catch (error) {
      console.error(error);
      setStatus({ message: "Connection failed", type: 'error' });
    }
  };

  const joinPool = async () => {
    if (!ethAmount || ethAmount <= 0) {
      alert("Please enter a valid amount");
      return;
    }
    
    try {
      setIsLoading(true);
      setStatus({ message: "Transaction pending...", type: 'info' });
      
      const tx = await contract.joinPool({
        value: ethers.utils.parseEther(ethAmount)
      });
      
      await tx.wait();
      setStatus({ message: "Successfully joined the pool!", type: 'success' });
      setEthAmount('');
      refreshData();
    } catch (error) {
      console.error(error);
      setStatus({ message: "Error: " + (error.reason || error.message), type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  const distributeReward = async () => {
    try {
      setIsLoading(true);
      setStatus({ message: "Distributing rewards...", type: 'info' });

      const tx = await contract.distributeReward();
      await tx.wait();

      setStatus({ message: "Rewards distributed! New round started.", type: 'success' });
      refreshData();
    } catch (error) {
      console.error(error);
      setStatus({ message: "Error: " + (error.reason || error.message), type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="container">
      <h1>Leruo's Sweepstake</h1>
      
      <div className="section">
        {!account ? (
          <button onClick={connectWallet}>Connect Wallet</button>
        ) : (
          <div className="info-row">
            <span className="label">Account:</span>
            <span className="value">
              {account.substring(0, 6)}...{account.substring(38)}
            </span>
          </div>
        )}
      </div>

      <div className="section">
        <h3>Pool Status</h3>
        <div className="info-row">
          <span className="label">Round ID:</span> 
          <span className="value">{roundId}</span>
        </div>
        <div className="info-row">
          <span className="label">Min Contribution:</span> 
          <span className="value">{minContribution}</span>
        </div>
        <div className="info-row">
          <span className="label">Round Ends:</span> 
          <span className="value">{roundEndTime}</span>
        </div>
        <div className="info-row">
          <span className="label">Status:</span> 
          <span className="value">{poolStatus}</span>
        </div>
      </div>

      <div className="section">
        <h3>Join Pool</h3>
        <input 
          type="number" 
          placeholder="Amount in ETH (e.g. 0.01)" 
          step="0.0000000000001"
          value={ethAmount}
          onChange={(e) => setEthAmount(e.target.value)}
          disabled={!account || isLoading}
        />
        <button 
          onClick={joinPool} 
          disabled={!account || isLoading}
        >
          {isLoading ? 'Processing...' : 'Enter Pool'}
        </button>
      </div>

      {/* Only show Admin section if the connected user is the owner */}
      {isOwner && (
        <div className="section">
          <h3>Admin Actions</h3>
          <button 
            onClick={distributeReward} 
            disabled={!canDistribute || isLoading}
            style={{ backgroundColor: canDistribute ? '#8e44ad' : '#95a5a6' }}
          >
            {isLoading ? 'Processing...' : 'Distribute Rewards'}
          </button>
          {!canDistribute && (
            <p style={{fontSize: '0.8rem', color: '#7f8c8d', marginTop: '0.5rem'}}>
              (Wait for round to end or participants to join)
            </p>
          )}
        </div>
      )}

      {status.message && (
        <div className={`status-message ${status.type}`}>
          {status.message}
        </div>
      )}
    </div>
  );
}

export default App;
