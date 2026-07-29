import { useState, useEffect } from 'react';
import { isAllowed, setAllowed, getUserInfo, signTransaction } from '@stellar/freighter-api';
import * as StellarSdk from '@stellar/stellar-sdk';

const CONTRACT_ID = 'CDLZFC3SYJYDVR7PXZC6SC3GXNMWXHWOVELR5GEFZXPH64K7FJJO6M35';
const RPC_URL = 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

function App() {
  const [address, setAddress] = useState<string | null>(null);
  const [question, setQuestion] = useState('What is your favorite programming language?');
  const [options, setOptions] = useState<{ name: string; votes: number }[]>([
    { name: 'Rust', votes: 12 },
    { name: 'TypeScript', votes: 8 },
    { name: 'Python', votes: 5 },
  ]);
  const [status, setStatus] = useState<{ type: 'error' | 'success' | 'loading'; msg: string } | null>(null);

  useEffect(() => {
    checkConnection();
  }, []);

  const checkConnection = async () => {
    try {
      if (await isAllowed()) {
        const user = await getUserInfo();
        if (user && user.publicKey) {
          setAddress(user.publicKey);
        }
      }
    } catch (e) {
      console.error('Error checking wallet connection:', e);
    }
  };

  const connectWallet = async () => {
    try {
      await setAllowed();
      await checkConnection();
    } catch (e) {
      console.error(e);
      setStatus({ type: 'error', msg: 'Failed to connect wallet.' });
    }
  };

  const vote = async (index: number) => {
    if (!address) {
      return setStatus({ type: 'error', msg: 'Please connect wallet first.' });
    }

    try {
      setStatus({ type: 'loading', msg: 'Preparing transaction...' });

      const server = new StellarSdk.rpc.Server(RPC_URL, { allowHttp: true });
      const account = await server.getAccount(address);
      const contract = new StellarSdk.Contract(CONTRACT_ID);

      const tx = new StellarSdk.TransactionBuilder(account, {
        fee: '10000',
        networkPassphrase: NETWORK_PASSPHRASE,
      })
        .addOperation(
          contract.call(
            'vote',
            StellarSdk.Address.fromString(address).toScVal(),
            StellarSdk.nativeToScVal(index, { type: 'u32' })
          )
        )
        .setTimeout(30)
        .build();

      const preparedTx = await server.prepareTransaction(tx);

      setStatus({ type: 'loading', msg: 'Please sign transaction in Freighter wallet...' });

      const signedXdr = await signTransaction(preparedTx.toXDR(), {
        networkPassphrase: NETWORK_PASSPHRASE,
      });

      if (!signedXdr) {
        throw new Error('User cancelled transaction signing.');
      }

      setStatus({ type: 'loading', msg: 'Submitting transaction to Stellar Testnet...' });

      const transactionToSubmit = StellarSdk.TransactionBuilder.fromXDR(
        signedXdr,
        NETWORK_PASSPHRASE
      ) as StellarSdk.Transaction;

      const response = await server.sendTransaction(transactionToSubmit);

      if (response.status === 'PENDING' || response.status === 'SUCCESS') {
        setStatus({
          type: 'success',
          msg: `Vote successfully cast for ${options[index].name}! Hash: ${response.hash.substring(0, 10)}...`,
        });
        setOptions((prev) =>
          prev.map((opt, i) => (i === index ? { ...opt, votes: opt.votes + 1 } : opt))
        );
      } else {
        setStatus({ type: 'error', msg: `Transaction failed with status: ${response.status}` });
      }
    } catch (e: any) {
      console.error('Vote error:', e);
      setStatus({ type: 'error', msg: e.message || 'Transaction failed.' });
    }
  };

  return (
    <div className="container">
      <div className="header">
        <h1>Live Poll</h1>
        {!address ? (
          <button className="button" onClick={connectWallet}>Connect Wallet</button>
        ) : (
          <div>Connected: {address.substring(0, 6)}...{address.substring(address.length - 4)}</div>
        )}
      </div>

      <div style={{ marginTop: '30px' }}>
        <h2>{question}</h2>
        {options.map((opt, i) => (
          <div key={i} className="poll-option">
            <span>{opt.name} - {opt.votes} votes</span>
            <button className="button" onClick={() => vote(i)} disabled={status?.type === 'loading'}>
              Vote
            </button>
          </div>
        ))}
      </div>

      {status && (
        <div className={status.type === 'error' ? 'error' : status.type === 'success' ? 'success' : ''}>
          {status.msg}
        </div>
      )}
    </div>
  );
}

export default App;
